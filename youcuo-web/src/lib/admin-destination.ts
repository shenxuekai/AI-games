export function adminDestination(value?: string | null) {
  return typeof value === 'string' && ['dashboard', 'library', 'feedback', 'integration', 'ratings','players','site','leaderboards','reports','logs','collections'].includes(value) ? value : '';
}
