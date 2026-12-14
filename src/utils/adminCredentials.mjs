export function buildAdminCredentialPayload({ username, currentUsername = '', currentPassword, newPassword = '', confirmNewPassword = '' }) {
  const normalizedUsername = String(username || '').trim().toLowerCase();
  const normalizedCurrentUsername = String(currentUsername || '').trim().toLowerCase();
  const usernameChanged = normalizedUsername !== normalizedCurrentUsername;
  const changingPassword = Boolean(newPassword);

  if (changingPassword && (newPassword.length < 4 || newPassword.length > 128)) {
    return { error: 'New password must be 4-128 characters.' };
  }
  if (changingPassword && newPassword !== confirmNewPassword) {
    return { error: 'New password and confirmation do not match.' };
  }
  if ((usernameChanged || changingPassword) && !currentPassword) {
    return { error: 'Enter your current password to update login credentials.' };
  }
  if (!usernameChanged && !changingPassword) {
    return { error: 'Enter a new username or password to update.' };
  }

  return {
    payload: {
      currentPassword,
      ...(usernameChanged ? { username: normalizedUsername } : {}),
      ...(changingPassword ? { newPassword } : {}),
    },
  };
}

export function adminCredentialErrorMessage(error) {
  if (error?.status === 409) {
    if (String(error.message || '').toLowerCase().includes('employee')) {
      return 'This username is already assigned to an Employee. Choose another username.';
    }
    return 'This username is already in use. Choose another username.';
  }
  if (error?.status === 401 && error?.data?.error?.code === 'INVALID_CURRENT_PASSWORD') return 'Current password is incorrect. Please try again.';
  if (error?.status === 401) return 'Your session has expired. Sign in again to continue.';
  if (error?.status === 403) return 'Only an Admin can change Admin login credentials.';
  if (error?.status === 400) return error.message || 'Check the username and password details and try again.';
  return error?.message || 'Unable to update login credentials. Please try again.';
}

export function canManageAdminCredentials(user) {
  return user?.accountType === 'admin';
}
