"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { acceptWorkspaceInviteAction } from "@/app/invite/[token]/actions";
import { ErrorNote, buttonClass } from "@/components/ui";

export function AcceptInviteClient({
  token,
  workspaceName,
}: {
  token: string;
  workspaceName: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const onAccept = () => {
    setError(null);
    startTransition(async () => {
      const answer = await acceptWorkspaceInviteAction(token);
      if (answer.ok) {
        router.push("/post");
        router.refresh();
      } else {
        setError(answer.error);
      }
    });
  };

  return (
    <div className="space-y-3">
      {error ? <ErrorNote message={error} /> : null}
      <button type="button" onClick={onAccept} disabled={pending} className={`${buttonClass.primary} w-full`}>
        {pending ? "Joining workspace..." : `Accept invitation & open ${workspaceName}`}
      </button>
    </div>
  );
}
