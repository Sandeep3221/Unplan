export interface Option { id: string; name: string }
export type PlatformRole = "USER" | "MODERATOR" | "ADMIN" | "SUPER_ADMIN";
export type AccountStatus = "ACTIVE" | "SUSPENDED";

export interface Profile {
  username: string | null;
  displayName: string | null;
  email: string;
  role?: PlatformRole;
  status?: AccountStatus;
  location: Option | null;
  interests: { interest: Option }[];
  bio: string | null;
  profileImageUrl: string | null;
  onboardingComplete: boolean;
}
