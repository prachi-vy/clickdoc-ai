import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Avatar from "../ui/Avatar";

type Props = {
  role: "user" | "assistant" | string;
  text: string;
  time?: string;
};

export default function ChatMessage({ role, text, time }: Props) {
  const isUser = role === "user";
  return (
    <div className={`chat-row ${isUser ? "chat-row-user" : "chat-row-assistant"}`}>
      {!isUser && (
        <div className="chat-avatar">
          <Avatar name={"AI"} />
        </div>
      )}

      <div className={`chat-bubble ${isUser ? "bubble-user" : "bubble-assistant"}`}>
        {isUser ? (
          <div className="chat-text">{text}</div>
        ) : (
          <div className="chat-text chat-markdown">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
          </div>
        )}
        {time && <div className="chat-time">{time}</div>}
      </div>

      {isUser && (
        <div className="chat-avatar user-avatar">
          <Avatar name={"You"} />
        </div>
      )}
    </div>
  );
}
