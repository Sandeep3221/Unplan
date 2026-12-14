export interface Option { id: string; name: string }
export interface Profile {
  username: string | null;
  displayName: string | null;
  email: string;
  location: Option | null;
  interests: { interest: Option }[];
  bio: string | null;
  profileImageUrl: string | null;
  onboardingComplete: boolean;
}
