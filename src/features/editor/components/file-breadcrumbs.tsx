import React from "react";
import { FileIcon } from "@react-symbols/icons/utils";

import { useFilePath } from "@/features/projects/hooks/use-files";
import { useEditor } from "@/features/editor/hooks/use-editor";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbPage,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import { Id } from "../../../../convex/_generated/dataModel";

export const FileBreadcrumbs = ({
  projectId,
}: {
  projectId: Id<"projects">;
}) => {
  const { activeTabId } = useEditor(projectId);
  const filePath = useFilePath(activeTabId);

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <div
            className="p-2 bg-background pl-4 border-b"
            tabIndex={0}
            aria-label="File breadcrumbs. Quick Open shortcut: Ctrl+P or Command+P"
          >
            <Breadcrumb>
              <BreadcrumbList className="sm:gap-0.5 gap-0.5">
                {filePath === undefined || !activeTabId ? (
                  <BreadcrumbItem className="text-sm">
                    <BreadcrumbPage>&nbsp;</BreadcrumbPage>
                  </BreadcrumbItem>
                ) : (
                  filePath.map((item, index) => {
                    const isLast = index === filePath.length - 1;

                    return (
                      <React.Fragment key={item._id}>
                        <BreadcrumbItem className="text-sm">
                          {isLast ? (
                            <BreadcrumbPage className="flex items-center gap-1">
                              <FileIcon
                                fileName={item.name}
                                autoAssign
                                className="size-4"
                              />
                              {item.name}
                            </BreadcrumbPage>
                          ) : (
                            <BreadcrumbLink href="#">{item.name}</BreadcrumbLink>
                          )}
                        </BreadcrumbItem>
                        {!isLast && <BreadcrumbSeparator />}
                      </React.Fragment>
                    );
                  })
                )}
              </BreadcrumbList>
            </Breadcrumb>
          </div>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          Quick Open: Ctrl + P / ⌘ + P
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
