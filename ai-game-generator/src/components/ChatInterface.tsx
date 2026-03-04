import React, { useState, useRef, useEffect } from 'react';
import type { ConversationMessage } from '../types';
import { AmazonQAssistant } from './AmazonQAssistant';
import './ChatInterface.css';

interface ChatInterfaceProps {
  messages: ConversationMessage[];
  onSendMessage: (message: string) => void;
  isProcessing: boolean;
  agentStatus?: string;
  amazonQContext?: any;
  onAmazonQSuggestion?: (suggestions: any[]) => void;
  onAmazonQInsight?: (insight: string) => void;
}

export const ChatInterface: React.FC<ChatInterfaceProps> = ({
  messages,
  onSendMessage,
  isProcessing,
  agentStatus,
  amazonQContext,
  onAmazonQSuggestion,
  onAmazonQInsight
}) => {
  const [inputValue, setInputValue] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = () => {
    if (messagesEndRef.current && typeof messagesEndRef.current.scrollIntoView === 'function') {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputValue.trim() && !isProcessing) {
      onSendMessage(inputValue.trim());
      setInputValue('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const formatTimestamp = (timestamp: Date) => {
    return timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="chat-interface">
      <div className="chat-header">
        <h2>AI Game Generator</h2>
        {agentStatus && (
          <div className="agent-status">
            <span className="status-indicator"></span>
            {agentStatus}
          </div>
        )}
      </div>

      <div className="messages-container">
        <div className="messages-list">
          {messages.length === 0 && (
            <div className="welcome-message">
              <p>Welcome! Describe any 2D game you'd like to create, and I'll generate it for you.</p>
              <div className="example-prompts">
                <p>Try something like:</p>
                <ul>
                  <li>"Create a simple platformer where you jump on enemies"</li>
                  <li>"Make a space shooter with asteroids"</li>
                  <li>"Build a maze game where you collect coins"</li>
                </ul>
              </div>
            </div>
          )}
          
          {messages.map((message, index) => (
            <div
              key={index}
              className={`message ${message.role === 'user' ? 'user-message' : 'assistant-message'}`}
            >
              <div className="message-content">
                <div className="message-text">{message.content}</div>
                <div className="message-timestamp">
                  {formatTimestamp(message.timestamp)}
                </div>
              </div>
            </div>
          ))}
          
          {isProcessing && (
            <div className="message assistant-message">
              <div className="message-content">
                <div className="typing-indicator">
                  <span></span>
                  <span></span>
                  <span></span>
                </div>
              </div>
            </div>
          )}
          
          <div ref={messagesEndRef} />
        </div>
      </div>

      <form className="input-form" onSubmit={handleSubmit}>
        <div className="input-container">
          <textarea
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Describe the game you want to create..."
            className="message-input"
            rows={1}
            disabled={isProcessing}
          />
          <button
            type="submit"
            className="send-button"
            disabled={!inputValue.trim() || isProcessing}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path d="m22 2-7 20-4-9-9-4z"/>
              <path d="M22 2 11 13"/>
            </svg>
          </button>
        </div>
      </form>

      {/* Integrated Amazon Q Assistant */}
      {amazonQContext && (
        <div className="amazon-q-integration">
          <AmazonQAssistant
            gameContext={amazonQContext}
            onSuggestion={onAmazonQSuggestion}
            onInsightGenerated={onAmazonQInsight}
            isVisible={true}
            className="chat-q-assistant"
          />
        </div>
      )}
    </div>
  );
};