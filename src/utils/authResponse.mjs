export function shouldInvalidateSession(status, data) {
  return status === 401 && data?.error?.code !== 'INVALID_CURRENT_PASSWORD';
}
