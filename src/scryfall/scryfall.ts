import type { Card } from "../types.ts";
import { NotFoundError, ScryfallClient } from "./client.ts";
import type { ScryfallCard, ScryfallList } from "./types.ts";

export function toCard(raw: ScryfallCard): Card {
  const face = raw.card_faces?.[0];
  return {
    id: raw.id,
    oracleId: raw.oracle_id ?? face?.oracle_id ?? raw.id,
    name: raw.name,
    setCode: raw.set,
    setName: raw.set_name,
    collectorNumber: raw.collector_number,
    manaCost: raw.mana_cost ?? face?.mana_cost ?? "",
    cmc: raw.cmc ?? 0,
    typeLine: raw.type_line ?? face?.type_line ?? "",
    oracleText: raw.oracle_text ?? face?.oracle_text ?? "",
    colors: raw.colors ?? face?.colors ?? [],
    colorIdentity: raw.color_identity ?? [],
    rarity: raw.rarity,
    imageUri: raw.image_uris?.normal ?? face?.image_uris?.normal ?? null,
  };
}

export async function searchCards(
  client: ScryfallClient,
  query: string,
): Promise<Card[]> {
  try {
    const list = await client.request<ScryfallList<ScryfallCard>>(
      `/cards/search?q=${encodeURIComponent(query)}&unique=cards`,
    );
    return list.data.map(toCard);
  } catch (err) {
    if (err instanceof NotFoundError) return [];
    throw err;
  }
}

export async function getPrintings(
  client: ScryfallClient,
  name: string,
): Promise<Card[]> {
  try {
    const list = await client.request<ScryfallList<ScryfallCard>>(
      `/cards/search?q=${encodeURIComponent(`!"${name}"`)}&unique=prints&order=released`,
    );
    return list.data.map(toCard);
  } catch (err) {
    if (err instanceof NotFoundError) return [];
    throw err;
  }
}

export async function autocomplete(
  client: ScryfallClient,
  q: string,
): Promise<string[]> {
  const result = await client.request<{ data: string[] }>(
    `/cards/autocomplete?q=${encodeURIComponent(q)}`,
  );
  return result.data;
}
