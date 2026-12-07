import { useState } from 'react'
import { Mark } from './Mark.tsx'
import { ConfirmDialog } from './ConfirmDialog.tsx'
import { SolidButton, TextButton } from './bits.tsx'
import { downloadText } from '../storage.ts'

export function Recovery({
  raw,
  message,
  onReset,
}: {
  raw: string
  message: string
  onReset: () => void
}) {
  const [confirming, setConfirming] = useState(false)

  return (
    <div className="shell">
      <p className="inline-flex items-center gap-2 text-[15px] font-medium tracking-[-0.02em]">
        <Mark className="size-[26px]" />
        Path
      </p>
      <div className="mt-16 max-w-md">
        <h1 className="text-[1.75rem] font-medium tracking-[-0.03em]">Saved goals couldn’t be read</h1>
        <p className="mt-4 text-[15px] leading-relaxed text-[#9a9a9a]">{message}</p>
        <p className="mt-3 text-[15px] leading-relaxed text-[#9a9a9a]">
          The copy in this browser is still there. Download it before starting over.
        </p>
        <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-3">
          <SolidButton
            type="button"
            onClick={() => downloadText('path-unreadable.json', raw)}
          >
            Download the copy
          </SolidButton>
          <TextButton type="button" onClick={() => setConfirming(true)}>
            Start over
          </TextButton>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        title="Start over"
        description="The saved data in this browser will be cleared."
        confirmLabel="Start over"
        onOpenChange={setConfirming}
        onConfirm={() => {
          setConfirming(false)
          onReset()
        }}
      />
    </div>
  )
}
