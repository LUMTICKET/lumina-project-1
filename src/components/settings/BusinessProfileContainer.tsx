import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { createProfile, updateProfile } from "../../services/kyb";
import type { BusinessProfile } from "./types";
import BusinessProfileForm from "./BusinessProfileForm";
import BusinessProfilePage from "./BusinessProfilePage";

interface BusinessProfileContainerProps {
  onBack: () => void;
}

export default function BusinessProfileContainer({
  onBack,
}: BusinessProfileContainerProps) {
  const { businessProfile, refreshBusinessProfile } = useAuth();
  const [isEditing, setIsEditing] = useState(false);

  const handleSave = async (profile: BusinessProfile) => {
    if (businessProfile?.id) {
      await updateProfile(businessProfile.id, profile);
    } else {
      const payload: Partial<BusinessProfile> = { ...profile };
      delete payload.id;
      delete payload.isVerified;
      await createProfile(
        payload as Omit<BusinessProfile, "id" | "isVerified" | "userId">,
      );
    }
    await refreshBusinessProfile();
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <BusinessProfileForm
        existing={businessProfile}
        onBack={() => setIsEditing(false)}
        onSave={handleSave}
      />
    );
  }

  return (
    <BusinessProfilePage
      profile={businessProfile}
      onBack={onBack}
      onEdit={() => setIsEditing(true)}
    />
  );
}
