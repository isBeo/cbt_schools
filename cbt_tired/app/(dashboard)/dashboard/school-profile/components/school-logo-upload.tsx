"use client"

import { useEffect, useState, useTransition } from "react"
import { uploadSchoolLogo } from "../../schools/actions"

type Props = {
  currentLogoUrl: string | null
}

export function SchoolLogoUpload({ currentLogoUrl }: Props) {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [message, setMessage] = useState("")
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [preview])

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const selectedFile = event.target.files?.[0] ?? null

    setFile(selectedFile)
    setMessage("")
    setPreview(selectedFile ? URL.createObjectURL(selectedFile) : null)
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!file) {
      setMessage("Please select a logo first.")
      return
    }

    const formData = new FormData()
    formData.append("file", file)

    startTransition(async () => {
      const result = await uploadSchoolLogo(formData)

      setMessage(result.message)

      if (result.success) {
        setFile(null)
        setPreview(null)
      }
    })
  }

  return (
    <div className="rounded-xl border bg-card p-6">
      <div className="mb-5">
        <h2 className="text-lg font-semibold">School Logo</h2>
        <p className="text-sm text-muted-foreground">
          Upload your school's logo for use on student reports.
        </p>
      </div>

      <div className="mb-6 flex min-h-40 items-center justify-center rounded-lg border border-dashed bg-muted/30 p-4">
        {preview || currentLogoUrl ? (
          <img
            src={preview || currentLogoUrl || ""}
            alt="School logo preview"
            className="max-h-36 max-w-full object-contain"
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            No school logo uploaded.
          </p>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="school-logo"
            className="mb-2 block text-sm font-medium"
          >
            Choose logo
          </label>

          <input
            id="school-logo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            disabled={isPending}
            className="block w-full text-sm file:mr-4 file:rounded-md file:border-0 file:bg-primary file:px-4 file:py-2 file:text-primary-foreground"
          />

          <p className="mt-2 text-xs text-muted-foreground">
            JPG, PNG or WebP. Maximum file size: 2 MB.
          </p>
        </div>

        {message && (
          <p className="text-sm" role="status">
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={!file || isPending}
          className="rounded-md bg-primary px-5 py-2 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? "Uploading..." : "Upload School Logo"}
        </button>
      </form>
    </div>
  )
}
