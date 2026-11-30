import type { ReactNode } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onOpenChange,
  hideCancel = false,
}: {
  open: boolean
  title: string
  description: ReactNode
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
  onOpenChange: (open: boolean) => void
  hideCancel?: boolean
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="gap-6 rounded-none bg-black p-6 ring-white/25">
        <AlertDialogHeader className="place-items-start text-left">
          <AlertDialogTitle className="text-left text-[1.125rem] font-medium tracking-[-0.02em]">
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-left text-[15px] leading-relaxed text-[#9a9a9a]">
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="rounded-none border-white/15 bg-transparent sm:justify-end">
          {hideCancel ? null : (
            <AlertDialogCancel className="h-11 rounded-none border-white/20 bg-transparent text-[#cfcfcf] hover:bg-white/5 hover:text-white">
              {cancelLabel}
            </AlertDialogCancel>
          )}
          <AlertDialogAction
            className="h-11 rounded-none bg-white text-black hover:bg-white/85"
            onClick={onConfirm}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
