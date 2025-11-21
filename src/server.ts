import express from 'express';
import cors from 'cors';
import axios from 'axios';
import {createParser, EventSourceMessage} from 'eventsource-parser';
import path from 'path';

const app = express();
const PORT = process.env.PORT || 3000;

// 中間件
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// 生成 JWT token 的函數
function generateToken(): string {
  const header = Buffer.from(JSON.stringify({"alg": "HS256", "typ": "JWT"})).toString("base64");
  const payload = Buffer.from(JSON.stringify({
    "id": "1999a7c9-91c5-40b5-8146-aa7892c465f5",
    "exp": 4907662168
  })).toString("base64");
  const sig = "VYg97nURsKQQ0U7J6CHENY55K2o4UpcSwsJDPcSn824";
  return `${header}.${payload.substring(0, payload.length - 1)}.${sig}`;
}

// SSE API 端點
app.post('/api/chat/stream', async (req, res): Promise<void> => {
  const { query, history_messages = [], chat_id = null, file_ids = [], features = {} } = req.body;

  if (!query) {
    res.status(400).json({ error: 'query is required' });
    return;
  }

  const url = 'https://chat.hkchat.app/goapi/v1/chat/stream';
  const token = generateToken();

  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  };

  // 合併 features，確保 guest 始終為 true
  const data = {
    "features": {
      "guest": true, // guest 必須始終為 true
      "bus": features.bus || false,
      "legal": features.legal || false,
      "finance": features.finance || false,
      "thinking": features.thinking || false,
      "weather": features.weather || false
    },
    "history_messages": history_messages,
    "file_ids": file_ids,
    "chat_id": chat_id,
    "query": query
  };

  // 在 try 塊外定義變量，以便在 catch 塊中也能訪問
  let currentChatId: string | null = chat_id;

  try {
    // 設置 SSE 響應頭
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // 禁用 nginx 緩衝

    const response = await axios.post(url, data, {
      headers,
      responseType: 'stream',
    });

    if (response.status !== 200) {
      res.write(`data: ${JSON.stringify({error: `API returned ${response.status}`})}\n\n`);
      res.end();
      return;
    }

    function onEvent(event: EventSourceMessage) {
      try {
        const line: {
          chat_id: string,
          content: string,
          done: boolean,
        } = JSON.parse(event.data);

        if (line.content === '[DONE]') {
          res.write(`data: ${JSON.stringify({done: true, chat_id: currentChatId})}\n\n`);
          res.end();
          return;
        }

        if (line.chat_id) {
          currentChatId = line.chat_id;
        }

        const delta = line.content;

        // 發送增量數據到客戶端
        res.write(`data: ${JSON.stringify({
          content: delta,
          chat_id: currentChatId,
          done: line.done || false
        })}\n\n`);
      } catch (err) {
        console.warn('JSON parse error:', err);
      }
    }

    const parser = createParser({onEvent});

    // 處理流式響應
    response.data.on('data', (chunk: Buffer) => {
      const str = chunk.toString();
      parser.feed(str);
    });

    response.data.on('end', () => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({done: true, chat_id: currentChatId})}\n\n`);
        res.end();
      }
    });

    response.data.on('error', (err: Error) => {
      console.error('Stream error:', err);
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({error: err.message})}\n\n`);
        res.end();
      }
    });

    // 處理客戶端斷開連接
    req.on('close', () => {
      if (response.data && typeof response.data.destroy === 'function') {
        response.data.destroy();
      }
    });

  } catch (err: any) {
    console.error('❌ Request error:', err.message);
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({error: err.message})}\n\n`);
      res.end();
    }
  }
});

// 健康檢查端點
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// 啟動服務器
app.listen(PORT, () => {
  console.log(`🚀 Server is running on http://localhost:${PORT}`);
});

