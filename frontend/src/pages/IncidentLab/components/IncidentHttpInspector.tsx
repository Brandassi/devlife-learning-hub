import { Network } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import AccessibleCodeBlock from "../../../components/code/AccessibleCodeBlock";
import type { IncidentPayloadSnippet } from "../../../services/incidentLabService";

type HttpInspectorTabId = "request" | "response" | "headers" | "payload";

interface IncidentHttpInspectorProps {
  ticketNumber: string;
  payload: IncidentPayloadSnippet;
}

export default function IncidentHttpInspector({
  ticketNumber,
  payload,
}: IncidentHttpInspectorProps) {
  const [activeTab, setActiveTab] = useState<HttpInspectorTabId>("request");
  const tabRefs = useRef<Record<HttpInspectorTabId, HTMLButtonElement | null>>({
    request: null,
    response: null,
    headers: null,
    payload: null,
  });

  const formattedReqHeaders = JSON.stringify(payload.headers, null, 2);
  const formattedResHeaders = payload.responseHeaders
    ? `\n\n// Response Headers\n${JSON.stringify(payload.responseHeaders, null, 2)}`
    : "";

  const tabs: readonly {
    id: HttpInspectorTabId;
    label: string;
    codeLabel: string;
    code: string;
  }[] = [
    {
      id: "request",
      label: "Request",
      codeLabel: `Requisição HTTP do chamado ${ticketNumber}`,
      code: `${payload.method} ${payload.endpoint}\n\n${
        payload.requestBody || "// Requisição sem corpo JSON (parâmetros apenas na rota/query)"
      }`,
    },
    {
      id: "response",
      label: "Response",
      codeLabel: `Resposta HTTP ${payload.responseStatus} do chamado ${ticketNumber}`,
      code: `HTTP/1.1 ${payload.responseStatus}\n\n${payload.responseBody}`,
    },
    {
      id: "headers",
      label: "Headers",
      codeLabel: `Cabeçalhos HTTP do chamado ${ticketNumber}`,
      code: `// Request Headers\n${formattedReqHeaders}${formattedResHeaders}`,
    },
    {
      id: "payload",
      label: "Payload",
      codeLabel: `Payload JSON do chamado ${ticketNumber}`,
      code: payload.requestBody || payload.responseBody,
    },
  ];

  const activeTabMeta = tabs.find((tab) => tab.id === activeTab) ?? tabs[0];

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = tabs[nextIndex];
      setActiveTab(targetTab.id);
      tabRefs.current[targetTab.id]?.focus();
    }
  };

  const statusTone =
    payload.responseStatus >= 500
      ? "incident-payload__status--5xx"
      : payload.responseStatus >= 400
        ? "incident-payload__status--4xx"
        : "incident-payload__status--2xx";

  return (
    <section
      className="incident-payload"
      aria-label={`Inspeção da chamada HTTP do chamado ${ticketNumber}`}
    >
      <div className="incident-payload__summary">
        <div className="incident-payload__summary-main">
          <Network size={15} strokeWidth={2} aria-hidden="true" />
          <span className="incident-payload__title">HTTP Inspector</span>
          <span className="incident-payload__method">{payload.method}</span>
          <code>{payload.endpoint}</code>
        </div>
        <span className={`incident-payload__status ${statusTone}`}>
          HTTP {payload.responseStatus}
        </span>
      </div>

      <div
        className="incident-payload__tabs"
        role="tablist"
        aria-label="Abas de inspeção HTTP"
      >
        {tabs.map((tab, index) => {
          const isSelected = tab.id === activeTabMeta.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[tab.id] = node;
              }}
              id={`incident-http-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`incident-http-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              className={`incident-payload__tab${
                isSelected ? " incident-payload__tab--active" : ""
              }`}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        id={`incident-http-panel-${activeTabMeta.id}`}
        role="tabpanel"
        aria-labelledby={`incident-http-tab-${activeTabMeta.id}`}
        className="incident-payload__block"
      >
        <AccessibleCodeBlock codeText={activeTabMeta.code} label={activeTabMeta.codeLabel}>
          <pre tabIndex={0} aria-label={activeTabMeta.codeLabel}>
            <code>{activeTabMeta.code}</code>
          </pre>
        </AccessibleCodeBlock>
      </div>
    </section>
  );
}
