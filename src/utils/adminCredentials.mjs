export function buildAdminCredentialPayload({ username, currentUsername = '', email, currentEmail = '', currentPassword, newPassword = '', confirmNewPassword = '' }) {
  const normalizedUsername = String(username || '').trim().toLowerCase();
  const normalizedCurrentUsername = String(currentUsername || '').trim().toLowerCase();
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedCurrentEmail = String(currentEmail || '').trim().toLowerCase();
  const usernameChanged = normalizedUsername !== normalizedCurrentUsername;
  const emailChanged = normalizedEmail !== normalizedCurrentEmail;
  const changingPassword = Boolean(newPassword);

  if (emailChanged && !/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
    return { error: 'Enter a valid Admin email address.' };
  }

  if (changingPassword && (newPassword.length < 4 || newPassword.length > 128)) {
    return { error: 'New password must be 4-128 characters.' };
  }
  if (changingPassword && newPassword !== confirmNewPassword) {
    return { error: 'New password and confirmation do not match.' };
  }
  if ((usernameChanged || emailChanged || changingPassword) && !currentPassword) {
    return { error: 'Enter your current password to update login credentials.' };
  }
  if (!usernameChanged && !emailChanged && !changingPassword) {
    return { error: 'Enter a new User ID, email or password to update.' };
  }

  return {
    payload: {
      currentPassword,
      ...(usernameChanged ? { username: normalizedUsername } : {}),
      ...(emailChanged ? { email: normalizedEmail } : {}),
      ...(changingPassword ? { newPassword } : {}),
    },
  };
}

export function adminCredentialErrorMessage(error) {
  if (error?.status === 409) {
    if (String(error.message || '').toLowerCase().includes('employee')) {
      return 'This username is already assigned to an Employee. Choose another username.';
    }
    if (String(error.message || '').toLowerCase().includes('email')) {
      return 'This email is already in use by another account. Choose another email.';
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
