import { useEffect, useState } from "react";
import { EMPTY_PROMO, fetchPublicPromo, type PublicPromoPayload } from "@/services/promo";

/**
 * Etapa 49 — carrega uma única vez por sessão os banners, descontos por plano e avisos
 * promocionais ativos. O servidor é a única fonte dos valores promocionais.
 */
let cache: PublicPromoPayload | null = null;
let inflight: Promise<PublicPromoPayload> | null = null;

export function invalidatePublicPromoCache() {
  cache = null;
  inflight = null;
}

export function usePublicPromo(): PublicPromoPayload {
  const [data, setData] = useState<PublicPromoPayload>(cache ?? EMPTY_PROMO);

  useEffect(() => {
    let alive = true;
    if (cache) {
      setData(cache);
      return;
    }
    if (!inflight) {
      inflight = fetchPublicPromo().then((payload) => {
        cache = payload;
        return payload;
      });
    }
    inflight
      .then((payload) => {
        if (alive) setData(payload);
      })
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, []);

  return data;
}
