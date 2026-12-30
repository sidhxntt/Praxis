export function plantIdFrom(pathname: string): string | undefined {
  return /\/share-card\/([0-9a-f-]{36})$/.exec(pathname)?.[1];
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export function cardPage(plant: { name: string; water_every_days: number } | null, link: string): string {
  if (!plant) return "<h1>No such plant</h1>";
  return `<h1>${escape(plant.name)}</h1><p>Every ${plant.water_every_days} days</p><a href="${link}">Open</a>`;
}
