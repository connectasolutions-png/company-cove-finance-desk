import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
export function EvolutionPairingQR({ code }: { code: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    setError(false);
    if (canvas.current)
      QRCode.toCanvas(canvas.current, code, { width: 256, margin: 2 }).catch(() => setError(true));
  }, [code]);
  return (
    <div className="cf-card-subtle p-5">
      <h3 className="font-bold">Conectar WhatsApp</h3>
      <p className="text-sm">
        Escaneie com o WhatsApp. O código fica apenas nesta tela e pode expirar.
      </p>
      {error ? (
        <p role="alert">Não foi possível exibir o QR Code.</p>
      ) : (
        <canvas
          ref={canvas}
          role="img"
          aria-label="QR Code para conectar a instância WhatsApp"
          className="mt-3 max-w-full"
        />
      )}
    </div>
  );
}
