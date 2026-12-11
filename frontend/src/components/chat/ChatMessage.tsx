import React from "react";
import Avatar from "../ui/Avatar";

type Props = {
  role: "user" | "assistant" | string;
  text: string;
  time?: string;
};

function renderInline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

export default function ChatMessage({ role, text, time }: Props) {
  const isUser = role === "user";
  const lines = text.split("\n");

  return (
    <div className={`chat-row ${isUser ? "chat-row-user" : "chat-row-assistant"}`}>
      {!isUser && (
        <div className="chat-avatar">
          <div className="ai-avatar" aria-label="ClickDoc AI">AI</div>
        </div>
      )}

      <div className={`chat-bubble ${isUser ? "bubble-user" : "bubble-assistant"}`}>
        <div className="chat-text">
          {lines.map((line, index) => {
            const bullet = /^[-•]\s/.test(line);
            const content = bullet ? line.replace(/^[-•]\s/, "") : line;
            return (
              <React.Fragment key={index}>
                {bullet ? <span className="chat-bullet"><span>•</span><span>{renderInline(content)}</span></span> : renderInline(line)}
                {index < lines.length - 1 && <br />}
              </React.Fragment>
            );
          })}
        </div>
        {time && <div className="chat-time">{time}</div>}
      </div>

      {isUser && (
        <div className="chat-avatar user-avatar">
          <Avatar name={"You"} size={36} />
        </div>
      )}
    </div>
  );
}
