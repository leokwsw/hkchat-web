class ChatApp {
  constructor() {
    this.currentChatId = null;
    this.isStreaming = false;
    this.historyMessages = [];
    this.features = {
      bus: false,
      legal: false,
      finance: false,
      thinking: false,
      weather: false
    };

    this.messageInput = document.getElementById('messageInput');
    this.sendButton = document.getElementById('sendButton');
    this.chatMessages = document.getElementById('chatMessages');
    this.charCount = document.getElementById('charCount');
    this.toggleFeaturesBtn = document.getElementById('toggleFeaturesBtn');
    this.featuresPanel = document.getElementById('featuresPanel');

    this.init();
  }

  init() {
    // 輸入框事件
    this.messageInput.addEventListener('input', () => {
      this.updateCharCount();
      this.adjustTextareaHeight();
      this.updateSendButton();
    });

    this.messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!this.sendButton.disabled) {
          this.sendMessage();
        }
      }
    });

    // 發送按鈕事件
    this.sendButton.addEventListener('click', () => {
      if (!this.sendButton.disabled) {
        this.sendMessage();
      }
    });

    // Features 切換按鈕
    this.toggleFeaturesBtn.addEventListener('click', () => {
      const isVisible = this.featuresPanel.style.display !== 'none';
      this.featuresPanel.style.display = isVisible ? 'none' : 'block';
    });

    // Features 複選框事件
    const featureCheckboxes = {
      bus: document.getElementById('featureBus'),
      legal: document.getElementById('featureLegal'),
      finance: document.getElementById('featureFinance'),
      thinking: document.getElementById('featureThinking'),
      weather: document.getElementById('featureWeather')
    };

    Object.keys(featureCheckboxes).forEach(key => {
      featureCheckboxes[key].addEventListener('change', (e) => {
        this.features[key] = e.target.checked;
      });
    });

    // 初始狀態
    this.updateCharCount();
    this.updateSendButton();
  }

  updateCharCount() {
    const count = this.messageInput.value.length;
    this.charCount.textContent = `${count} / 4000`;
  }

  adjustTextareaHeight() {
    this.messageInput.style.height = 'auto';
    this.messageInput.style.height = Math.min(this.messageInput.scrollHeight, 200) + 'px';
  }

  updateSendButton() {
    const hasText = this.messageInput.value.trim().length > 0;
    this.sendButton.disabled = !hasText || this.isStreaming;
  }

  addMessage(role, content, isStreaming = false) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${role}`;

    const avatar = document.createElement('div');
    avatar.className = 'message-avatar';
    avatar.textContent = role === 'user' ? '👤' : '🤖';

    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';

    if (isStreaming) {
      const typingIndicator = document.createElement('div');
      typingIndicator.className = 'typing-indicator';
      typingIndicator.innerHTML = '<span></span><span></span><span></span>';
      contentDiv.appendChild(typingIndicator);
    } else {
      // 用戶訊息使用純文本，助手訊息使用 Markdown
      if (role === 'assistant' && typeof marked !== 'undefined' && content) {
        try {
          contentDiv.innerHTML = marked.parse(content);
        } catch (e) {
          console.error('Markdown parse error:', e);
          contentDiv.textContent = content;
        }
      } else {
        contentDiv.textContent = content || '';
      }
    }

    messageDiv.appendChild(avatar);
    messageDiv.appendChild(contentDiv);

    // 移除歡迎訊息
    const welcomeMessage = this.chatMessages.querySelector('.welcome-message');
    if (welcomeMessage) {
      welcomeMessage.remove();
    }

    this.chatMessages.appendChild(messageDiv);
    this.scrollToBottom();

    return {messageDiv, contentDiv};
  }

  updateMessage(contentDiv, content) {
    // 移除打字指示器
    const typingIndicator = contentDiv.querySelector('.typing-indicator');
    if (typingIndicator) {
      typingIndicator.remove();
    }

    // 使用 Markdown 渲染（僅對助手訊息）
    if (typeof marked !== 'undefined' && content) {
      try {
        contentDiv.innerHTML = marked.parse(content);
      } catch (e) {
        console.error('Markdown parse error:', e);
        contentDiv.textContent = content;
      }
    } else {
      contentDiv.textContent = content || '';
    }
    this.scrollToBottom();
  }

  scrollToBottom() {
    this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
  }

  async sendMessage() {
    const query = this.messageInput.value.trim();
    if (!query || this.isStreaming) return;

    // 禁用輸入
    this.isStreaming = true;
    this.messageInput.disabled = true;
    this.updateSendButton();

    // 添加用戶訊息
    this.addMessage('user', query);
    this.historyMessages.push({role: 'user', content: query});

    // 清空輸入框
    this.messageInput.value = '';
    this.updateCharCount();
    this.adjustTextareaHeight();

    // 添加助手訊息（流式）
    const {contentDiv} = this.addMessage('assistant', '', true);
    let fullContent = '';

    try {
      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: query,
          history_messages: this.historyMessages.slice(0, -1), // 排除剛添加的用戶訊息
          chat_id: this.currentChatId,
          file_ids: [],
          features: this.features
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const {done, value} = await reader.read();

        if (done) break;

        buffer += decoder.decode(value, {stream: true});
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));

              if (data.error) {
                throw new Error(data.error);
              }

              if (data.content) {
                fullContent += data.content;
                this.updateMessage(contentDiv, fullContent);
              }

              if (data.chat_id) {
                this.currentChatId = data.chat_id;
              }

              if (data.done) {
                this.historyMessages.push({role: 'assistant', content: fullContent});
                if (data.chat_id) {
                  this.currentChatId = data.chat_id;
                }
                break;
              }
            } catch (e) {
              console.error('Parse error:', e);
            }
          }
        }
      }

    } catch (error) {
      console.error('Error:', error);
      contentDiv.innerHTML = `<div class="error-message">❌ 發生錯誤: ${error.message}</div>`;
    } finally {
      // 恢復輸入
      this.isStreaming = false;
      this.messageInput.disabled = false;
      this.updateSendButton();
      this.messageInput.focus();
    }
  }
}

// 初始化應用
document.addEventListener('DOMContentLoaded', () => {
  new ChatApp();
});

