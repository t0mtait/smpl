export type Message = { type: "success" | "error"; text: string };

/** What came of a save, next to the form that made it. */
export default function Notice({ message }: { message: Message | null }) {
  if (!message) return null;
  return (
    <p
      role="status"
      className={`rounded-lg border px-3 py-1.5 text-xs ${
        message.type === "success"
          ? "border-accent/30 bg-accent-soft text-accent"
          : "border-danger-line bg-danger-soft text-danger"
      }`}
    >
      {message.text}
    </p>
  );
}
