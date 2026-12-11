"use client";

import { Pencil } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { renameDeviceAction } from "@/app/actions/devices";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fr } from "@/i18n/fr";

type DeviceNameEditorProps = {
  deviceId: string;
  initialName: string;
};

export function DeviceNameEditor({
  deviceId,
  initialName,
}: DeviceNameEditorProps) {
  const [name, setName] = useState(initialName);
  const [draft, setDraft] = useState(initialName);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function openEditor() {
    setDraft(name);
    setOpen(true);
  }

  function save() {
    const next = draft.trim();
    if (!next || next === name) {
      setOpen(false);
      return;
    }
    startTransition(async () => {
      try {
        const updated = await renameDeviceAction({
          deviceId,
          name: next,
        });
        setName(updated.name);
        setOpen(false);
        toast.success(fr.devices.nameSaved);
      } catch {
        toast.error(fr.common.error);
      }
    });
  }

  return (
    <>
      <div className="flex min-w-0 items-center gap-1">
        <h3 className="truncate font-semibold">{name}</h3>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 shrink-0"
          aria-label={`${fr.common.edit} ${name}`}
          onClick={openEditor}
        >
          <Pencil className="size-3.5" />
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{fr.devices.editName}</DialogTitle>
          </DialogHeader>
          <div className="space-y-1 py-2">
            <Label htmlFor={`device-name-${deviceId}`}>{fr.devices.name}</Label>
            <Input
              id={`device-name-${deviceId}`}
              value={draft}
              maxLength={80}
              autoFocus
              onChange={(e) => {
                setDraft(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  save();
                }
              }}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setOpen(false);
              }}
            >
              {fr.common.cancel}
            </Button>
            <Button
              type="button"
              disabled={pending || draft.trim().length === 0}
              onClick={save}
            >
              {fr.common.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
