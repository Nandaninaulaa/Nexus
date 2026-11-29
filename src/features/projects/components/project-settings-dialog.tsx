"use client";

import { useEffect, useState } from "react";
import { CheckCircle2Icon, SettingsIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";

import { Id } from "../../../../convex/_generated/dataModel";
import {
  useProject,
  useDeleteProject,
  useUpdateProjectSettings,
} from "../hooks/use-projects";
import { DeleteProjectDialog } from "./delete-project-dialog";

interface ProjectSettingsDialogProps {
  projectId: Id<"projects">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const ProjectSettingsDialog = ({
  projectId,
  open,
  onOpenChange,
}: ProjectSettingsDialogProps) => {
  const router = useRouter();
  const project = useProject(projectId);
  const deleteProject = useDeleteProject();
  const updateProjectSettings = useUpdateProjectSettings();

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [installCommand, setInstallCommand] = useState(project?.settings?.installCommand ?? "");
  const [devCommand, setDevCommand] = useState(project?.settings?.devCommand ?? "");

  const currentInstallCommand = project?.settings?.installCommand ?? "";
  const currentDevCommand = project?.settings?.devCommand ?? "";

  useEffect(() => {
    if (open && project) {
      setInstallCommand(currentInstallCommand);
      setDevCommand(currentDevCommand);
    }
  }, [open, project, currentInstallCommand, currentDevCommand]);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteProject({ id: projectId });
      toast.success("Project deleted successfully");
      setDeleteDialogOpen(false);
      onOpenChange(false);
      router.push("/");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to delete project";
      toast.error(message);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSave = async () => {
    if (!project) return;

    setIsSaving(true);
    setSaved(false);
    try {
      await updateProjectSettings({
        id: projectId,
        settings: {
          ...project.settings,
          installCommand: installCommand.trim(),
          devCommand: devCommand.trim(),
        },
      });
      setSaved(true);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to save project settings";
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setInstallCommand(currentInstallCommand);
      setDevCommand(currentDevCommand);
      setSaved(false);
    }
    onOpenChange(nextOpen);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <SettingsIcon className="size-5 text-muted-foreground" />
              <DialogTitle tabIndex={-1} data-dialog-autofocus="">
                Project Settings
              </DialogTitle>
            </div>
            <DialogDescription>
              Manage settings and configuration for {project?.name ?? "this project"}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1">
              <h4 className="text-sm font-medium">Project Name</h4>
              <p className="text-xs text-muted-foreground">
                {project?.name ?? "Loading..."}
              </p>
            </div>

            <Separator />

            <div className="space-y-3">
              <h4 className="text-sm font-semibold">Build Settings</h4>
              <div className="space-y-1.5">
                <label htmlFor="project-install-command" className="text-sm font-medium">
                  Install command
                </label>
                <Input
                  id="project-install-command"
                  value={installCommand}
                  onChange={(event) => {
                    setInstallCommand(event.target.value);
                    setSaved(false);
                  }}
                  placeholder="npm install"
                  disabled={!project || isSaving}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="project-dev-command" className="text-sm font-medium">
                  Development command
                </label>
                <Input
                  id="project-dev-command"
                  value={devCommand}
                  onChange={(event) => {
                    setDevCommand(event.target.value);
                    setSaved(false);
                  }}
                  placeholder="npm run dev"
                  disabled={!project || isSaving}
                />
              </div>
              <div className="flex items-center gap-3">
                <Button size="sm" onClick={handleSave} disabled={!project || isSaving}>
                  {isSaving ? "Saving..." : "Save settings"}
                </Button>
                {saved && (
                  <span
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5 rounded-full border border-green-600/30 bg-green-600/10 px-2.5 py-1 text-xs font-medium text-green-700 dark:text-green-400"
                  >
                    <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
                    Saved
                  </span>
                )}
              </div>
            </div>

            <Separator />

            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-destructive flex items-center gap-1.5">
                <Trash2Icon className="size-4" />
                Danger Zone
              </h4>
              <p className="text-xs text-muted-foreground">
                Permanently delete this project, along with all of its files, conversations, and data.
              </p>
              <Button
                variant="destructive"
                size="sm"
                className="w-full sm:w-auto"
                onClick={() => setDeleteDialogOpen(true)}
              >
                Delete this project
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <DeleteProjectDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        projectName={project?.name ?? ""}
        onConfirm={handleDelete}
        isDeleting={isDeleting}
      />
    </>
  );
};
