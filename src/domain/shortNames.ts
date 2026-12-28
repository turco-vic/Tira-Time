/** Primeiro nome de cada um. Se repetir, entra a inicial do segundo: "João P." e "João V." */
export function shortNames(people: { id: string; name: string }[]): Map<string, string> {
  const words = (name: string) => name.trim().split(/\s+/);
  const count = new Map<string, number>();
  for (const { name } of people) {
    const first = words(name)[0]!.toLowerCase();
    count.set(first, (count.get(first) ?? 0) + 1);
  }
  return new Map(
    people.map(({ id, name }) => {
      const [first, second] = words(name);
      return [id, second && count.get(first!.toLowerCase())! > 1 ? `${first} ${second[0]}.` : first!];
    }),
  );
}
