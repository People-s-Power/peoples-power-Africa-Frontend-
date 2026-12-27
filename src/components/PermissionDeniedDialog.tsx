import React from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PERMISSION_DENIED_EVENT } from "@/utils/permission-feedback";

type PermissionDetail = {
  title?: string;
  message?: string;
};

export default function PermissionDeniedDialog(): JSX.Element {
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState("Permission required");
  const [message, setMessage] = React.useState(
    "You do not have permission to perform this action. Contact your organization owner or admin if you need access."
  );

  React.useEffect(() => {
    const handler = (event: Event) => {
      const customEvent = event as CustomEvent<PermissionDetail>;
      const detail = customEvent?.detail || {};
      setTitle(detail.title || "Permission required");
      setMessage(
        detail.message ||
          "You do not have permission to perform this action. Contact your organization owner or admin if you need access."
      );
      setOpen(true);
    };

    window.addEventListener(PERMISSION_DENIED_EVENT, handler as EventListener);
    return () =>
      window.removeEventListener(PERMISSION_DENIED_EVENT, handler as EventListener);
  }, []);

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={() => setOpen(false)}>OK</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

