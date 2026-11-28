export type BestConversationDto = {
  id: string;
  title: string;
  note: string | null;
  agent_label: string | null;
  gapify_href: string | null;
  image_url: string;
  sort_order?: number;
};

export type BestConversationCard = {
  id: string;
  title: string;
  note: string | null;
  agentLabel: string | null;
  gapifyHref: string | null;
  imageUrl: string;
};

export function mapBestConversation(d: BestConversationDto): BestConversationCard {
  return {
    id: d.id,
    title: d.title,
    note: d.note,
    agentLabel: d.agent_label,
    gapifyHref: d.gapify_href,
    imageUrl: d.image_url,
  };
}
