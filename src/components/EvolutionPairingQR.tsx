import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";

/**
 * Exibe o QR Code real retornado pela Evolution API.
 * A Evolution pode devolver a imagem pronta (data:image/...) ou o texto do QR;
 * ambos são suportados. O código fica apenas nesta tela e nunca é armazenado.
 */
export function EvolutionPairingQR({ code }: { code: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState(false);
  const isImage = /^data:image\//i.test(code.trim());

  useEffect(() => {
    setError(false);
    if (isImage) return;
    if (canvas.current)
      QRCode.toCanvas(canvas.current, code, { width: 256, margin: 2 }).catch(() => setError(true));
  }, [code, isImage]);

  return (
    <div className="cf-card-subtle p-5">
      <h3 className="font-bold">Conectar WhatsApp</h3>
      <p className="text-sm">
        Escaneie com o WhatsApp. O código fica apenas nesta tela e pode expirar.
      </p>
      {error ? (
        <p role="alert">Não foi possível exibir o QR Code.</p>
      ) : isImage ? (
        <img
          src={code}
          alt="QR Code para conectar a instância WhatsApp"
          className="mt-3 max-w-full rounded-lg bg-white p-2"
          width={256}
          height={256}
        />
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
