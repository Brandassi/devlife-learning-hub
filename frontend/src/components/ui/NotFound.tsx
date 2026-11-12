interface NotFoundProps {
  message?: string;
}

export default function NotFound({
  message = "Conteúdo não encontrado",
}: NotFoundProps) {
  return (
    <p
      style={{
        color: "#A1A1AA",
      }}
    >
      {message}
    </p>
  );
}
