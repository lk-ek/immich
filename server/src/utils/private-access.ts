import { UnauthorizedException } from '@nestjs/common';
import type { AuthDto } from 'src/dtos/auth.dto.js';

export function canViewPrivate(auth: AuthDto) {
  return !!auth.session?.hasElevatedPermission && !auth.apiKey && !auth.sharedLink;
}

export function privateLibraryOwner(auth: AuthDto, requested: boolean) {
  if (!requested) {
    return;
  }
  if (!canViewPrivate(auth)) {
    throw new UnauthorizedException('Private library requires an unlocked session');
  }
  return auth.user.id;
}
