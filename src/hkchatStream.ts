import axios from 'axios';
import {createParser, EventSourceMessage} from 'eventsource-parser';

(async _ => {
  const url = 'https://chat.hkchat.app/goapi/v1/chat/stream';

  let header = Buffer.from(JSON.stringify({"alg": "HS256", "typ": "JWT"})).toString("base64");
  let payload = Buffer.from(JSON.stringify({
    "id": "1999a7c9-91c5-40b5-8146-aa7892c465f5",
    "exp": 4907662168
  })).toString("base64");
  let sig = "VYg97nURsKQQ0U7J6CHENY55K2o4UpcSwsJDPcSn824"
  let token = `${header}.${payload.substring(0, payload.length - 1)}.${sig}`

  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  };

  const data = {
    "features": {
      "guest": true,
      "bus": false,
      "legal": false,
      "finance": false,
      "thinking": false,
      "weather": false
    },
    "history_messages": [
      {
        "content": "Draw A red super car",
        "role": "user"
      }
    ],
    "file_ids": [],
    "chat_id": null,
    "query": "Draw A red super car"
  };

  async function fetchImageUrlFromSSE() {
    try {
      const response = await axios.post(url, data, {
        headers,
        responseType: 'stream',
      });

      if (response.status !== 200) {
        console.error(`API returned status code ${response.status}`);
        return {success: false, error: `API returned ${response.status}`};
      }

      let fullResponse = '';

      function onEvent(event: EventSourceMessage) {
        const line: {
          chat_id: string,
          content: string,
          done: boolean,
        } = JSON.parse(event.data);
        console.log("line", line);
        if (line.content === '[DONE]') return;

        try {
          const delta = line.content
          fullResponse += delta;
        } catch (err) {
          console.warn('JSON parse error:', err);
        }
      }

      const parser = createParser({onEvent})

      for await (const chunk of response.data) {
        const str = chunk.toString();
        parser.feed(str);
      }
      return {success: true, response: fullResponse}

    } catch (err: any) {
      console.error('❌ Request error:', err.message);
      return {success: false, error: err.message};
    }
  }

  let res = await fetchImageUrlFromSSE();

  console.log(res)
})()
