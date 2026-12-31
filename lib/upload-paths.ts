export function mediaPathPrefix(userId: string): string {
  return `memories/${userId}/`;
}

export function posterPathPrefix(userId: string): string {
  return `posters/${userId}/`;
}

function isOwnedPath(userId: string, pathname: string, prefix: string): boolean {
  if (!userId || !pathname.startsWith(prefix)) {
    return false;
  }
  const remainder = pathname.slice(prefix.length);
  return remainder.length > 0 && !remainder.includes("..");
}

export function isOwnedMediaPath(userId: string, pathname: string): boolean {
  return isOwnedPath(userId, pathname, mediaPathPrefix(userId));
}

export function isOwnedPosterPath(userId: string, pathname: string): boolean {
  return isOwnedPath(userId, pathname, posterPathPrefix(userId));
}
