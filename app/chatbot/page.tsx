import type { Metadata } from "next";
import { Chatbot } from "./chatbot";
import "./chatbot.css";

export const metadata: Metadata = {
  title: "Chatbot policial | Base Operativa",
  description: "Prototipo de consulta operativa con fuentes jurídicas.",
  robots: { index: false, follow: false },
};

export default function ChatbotPage() {
  return <Chatbot />;
}
