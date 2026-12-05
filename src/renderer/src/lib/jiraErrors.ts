/** Human-readable reason for a failed Jira worklog. */
export function jiraErrorText(error?: string): string {
  if (!error) return 'unknown error'
  if (error === 'Not authenticated') return 'Jira is not connected'
  if (error.startsWith('HTTP 401') || error.startsWith('HTTP 403')) return 'Jira refused access'
  if (error.startsWith('HTTP 404')) return 'issue not found'
  return error
}
