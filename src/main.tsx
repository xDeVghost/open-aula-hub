import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

interface ErrorBoundaryState {
  error: Error | null;
  componentStack: string;
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null, componentStack: "" };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("UI ErrorBoundary caught:", error, info.componentStack);
    this.setState({ error, componentStack: info.componentStack ?? "" });
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: "100vh",
            background: "#0b0d12",
            color: "#f1f5f9",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            fontFamily: '"Segoe UI", system-ui, sans-serif',
          }}
        >
          <div
            style={{
              maxWidth: 680,
              width: "100%",
              background: "#131722",
              border: "1px solid #f43f5e66",
              borderRadius: 16,
              padding: 24,
              boxShadow: "0 12px 36px rgba(0,0,0,0.45)",
            }}
          >
            <h1 style={{ margin: "0 0 8px", fontSize: 18, color: "#fb7185" }}>
              Произошла ошибка интерфейса
            </h1>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: "#cbd5e1" }}>
              {this.state.error.message || String(this.state.error)}
            </p>
            <pre
              style={{
                margin: "0 0 16px",
                padding: 12,
                borderRadius: 10,
                background: "#0b0d12",
                border: "1px solid #23293a",
                color: "#94a3b8",
                fontSize: 11,
                lineHeight: 1.5,
                maxHeight: 260,
                overflow: "auto",
                whiteSpace: "pre-wrap",
                userSelect: "text",
              }}
            >
              {[this.state.error.stack, this.state.componentStack]
                .filter(Boolean)
                .join("\n\n")}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: "9px 18px",
                borderRadius: 10,
                border: "none",
                background: "linear-gradient(90deg, #38bdf8, #6366f1)",
                color: "#fff",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Перезагрузить интерфейс
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
