import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { getProfile, updateProfile, type ProfileData } from "@/lib/auth/profile.functions";

type Props = {
  owner: string;
  onCancel: () => void;
  onSaving: (saving: boolean) => void;
  onSaved: (publicHandle?: string) => void;
};

export function ProfileDetailsEditor(props: Props) {
  const query = useQuery({
    queryKey: ["profile-editor", props.owner],
    queryFn: () => getProfile(),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (query.isPending) return <p role="status">Loading profile details…</p>;
  if (!query.data) {
    return (
      <div className="flex items-center gap-2 text-sm" role="status">
        Profile details are unavailable.
        <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </div>
    );
  }
  return <ProfileDetailsForm {...props} profile={query.data} />;
}

function ProfileDetailsForm({
  profile,
  onCancel,
  onSaving,
  onSaved,
}: Props & { profile: ProfileData }) {
  const [displayName, setDisplayName] = useState(profile.displayName ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [handle, setHandle] = useState(profile.publicHandle ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const normalized = handle.trim().toLowerCase();
    const publicHandle =
      profile.canEditHandle && normalized !== (profile.publicHandle ?? "") ? normalized : undefined;
    setSaving(true);
    onSaving(true);
    setError("");
    try {
      await updateProfile({ data: { displayName, bio, publicHandle } });
      onSaved(publicHandle);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save your profile.");
    } finally {
      setSaving(false);
      onSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <fieldset disabled={saving} className="space-y-4">
        {profile.canEditHandle && (
          <label className="block space-y-1 text-sm font-medium">
            Public profile handle
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="text-muted-foreground">
                /profile/
              </span>
              <Input
                value={handle}
                onChange={(event) => setHandle(event.target.value)}
                aria-describedby="profile-handle-help"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={60}
              />
            </span>
            <span
              id="profile-handle-help"
              className="block text-xs font-normal text-muted-foreground"
            >
              Previous links continue to open your profile.
            </span>
          </label>
        )}
        <label className="block space-y-1 text-sm font-medium">
          Display name
          <Input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            maxLength={50}
          />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          Private bio
          <textarea
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            maxLength={300}
            rows={4}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </label>
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}
