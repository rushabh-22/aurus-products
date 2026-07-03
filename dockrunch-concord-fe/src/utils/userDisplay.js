const cleanText = (value) => String(value ?? '').trim();

const emailName = (value) => {
  const email = cleanText(value);
  if (!email) return '';
  return email.split('@')[0] || email;
};

export const getUserDisplayName = (user, fallback = 'User') => {
  if (!user) return fallback;

  const firstName = cleanText(user.first_name ?? user.firstName);
  const lastName = cleanText(user.last_name ?? user.lastName);
  const joinedName = [firstName, lastName].filter(Boolean).join(' ');
  if (joinedName) return joinedName;

  const explicitName = cleanText(
    user.full_name
    ?? user.fullName
    ?? user.display_name
    ?? user.displayName
    ?? user.name
  );
  if (explicitName) return explicitName;

  const companyName = cleanText(user.company_name ?? user.companyName);
  if (companyName) return companyName;

  return emailName(user.email ?? user.username) || fallback;
};

export const getUserInitials = (user, fallback = 'U') => {
  if (!user) return fallback;

  const firstName = cleanText(user.first_name ?? user.firstName);
  const lastName = cleanText(user.last_name ?? user.lastName);
  if (firstName || lastName) {
    return `${firstName[0] || ''}${lastName[0] || ''}`.toUpperCase() || fallback;
  }

  const displayName = getUserDisplayName(user, '');
  const parts = displayName.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  if (parts[0]?.[0]) {
    return parts[0][0].toUpperCase();
  }

  return fallback;
};
