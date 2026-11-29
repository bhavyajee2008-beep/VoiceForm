import { useState, useRef, useEffect } from 'react';
import { Sparkles, X, Send } from 'lucide-react';
import { api } from '../api/client';

export default function GeminiHelpDrawer({
  isOpen,
  onOpen,
  onClose,
  formName,
  question
}) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  // Maintain conversation history across the form session; reset only if switching forms
  useEffect(() => {
    setMessages([]);
    setInput('');
    setError('');
  }, [formName]);

  useEffect(() => {
    if (isOpen && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, isOpen]);

  const sendMessage = async (textToSend) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || loading) return;

    const userMsg = { role: 'user', text: trimmed };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (textToSend === undefined) setInput('');
    setLoading(true);
    setError('');

    try {
      const { reply } = await api.askHelp({
        formName,
        questionText: question?.text || '',
        questionType: question?.type || 'text',
        questionHint: question?.hint || '',
        history: messages.slice(-6),
        userMessage: trimmed
      });
      setMessages([...nextHistory, { role: 'assistant', text: reply }]);
    } catch (err) {
      setError(err.message || 'Could not reach Gemini Help right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage();
  };

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          className="help-fab"
          onClick={onOpen}
          aria-label="Open Gemini Help"
        >
          <Sparkles size={17} />
          <span>Help / मदद</span>
        </button>
      )}

      {isOpen && (
        <div
          className="drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Gemini Form Help"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div className="help-drawer">
            <div className="help-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontFamily: 'var(--font-serif)', fontWeight: 500, fontSize: '1.35rem' }}>
                <Sparkles size={18} style={{ color: 'var(--color-vitality-dark)' }} />
                <span>Gemini Help</span>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={onClose}
                aria-label="Close help panel"
              >
                <X size={16} />
                <span>Back</span>
              </button>
            </div>

            <div className="help-context">
              <div className="eyebrow" style={{ marginBottom: '2px' }}>{formName}</div>
              <div style={{ color: 'var(--color-ink-secondary)' }}>
                Question: <strong style={{ color: 'var(--color-ink-primary)' }}>{question?.text}</strong>
              </div>
            </div>

            <div className="help-messages" ref={listRef}>
              {messages.length === 0 && (
                <div className="card-muted" style={{ fontSize: '0.95rem' }}>
                  <p style={{ margin: '0 0 10px' }}>
                    Ask anything in <strong>Hindi</strong> or <strong>English</strong>. I will explain this question simply.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => sendMessage('इसका क्या मतलब है? मुझे क्या बोलना है?')}
                    >
                      इसका क्या मतलब है?
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => sendMessage('What should I say for this question? Give an example.')}
                    >
                      Give me an example
                    </button>
                  </div>
                </div>
              )}

              {messages.map((msg, idx) => (
                <div key={idx} className={`chat-bubble ${msg.role}`}>
                  {msg.text}
                </div>
              ))}

              {loading && (
                <div className="chat-bubble assistant" style={{ color: 'var(--text-muted)' }}>
                  Thinking...
                </div>
              )}

              {error && (
                <div className="alert alert-error" style={{ marginBottom: 0 }}>
                  {error}
                </div>
              )}
            </div>

            <form className="help-input-bar" onSubmit={handleSubmit}>
              <input
                type="text"
                className="input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask in Hindi or English..."
                autoFocus
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading || !input.trim()}
                aria-label="Send question"
                style={{ minHeight: '48px', padding: '0 18px' }}
              >
                <Send size={18} />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
