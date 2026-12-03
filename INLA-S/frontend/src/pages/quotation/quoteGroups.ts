export function isAdmin(groups: string[]): boolean {
  return groups.includes("ADMIN");
}
