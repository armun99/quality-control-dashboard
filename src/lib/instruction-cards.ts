export type InstructionCard = {
  id: string;
  personName: string;
  title: string;
  href: string;
  imageUrl: string | null;
};

export type InstructionArticleDto = {
  id: string;
  person_name: string;
  title: string;
  href: string;
  image_url: string | null;
};

export function mapInstructionArticle(d: InstructionArticleDto): InstructionCard {
  return {
    id: d.id,
    personName: d.person_name,
    title: d.title,
    href: d.href,
    imageUrl: d.image_url,
  };
}
