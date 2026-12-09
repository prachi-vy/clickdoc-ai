import React from "react";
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
        <div className="chat-text" dangerouslySetInnerHTML={{ __html: text.replace(/\n/g, "<br/>") }} />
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
