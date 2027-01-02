# Partial failure and retry

## In-memory

`executeInMemory` clones, applies the whole plan, then returns. There is no partial apply. A blocked policy/preflight/precondition returns the original clone and a `blocked` receipt.

## `.xlsx`

- Dry-run does not create the output file or a staging directory.
- Apply writes and reads back a complete XLSX in a private sibling staging directory; the normalized snapshot must match before publication.
- A new destination is created with an exclusive filesystem link. If the name already exists (including a dangling link), the adapter refuses to replace it. Filesystems that cannot create this hard link fail closed with `xlsx_write_failed`. For example, [exFAT and FAT32 do not support hard links](https://learn.microsoft.com/en-us/windows/win32/fileio/filesystem-functionality-comparison#functionality). Export to a new filename on a hard-link-capable local volume (such as NTFS on Windows), then copy the verified file to a new destination name on the external drive without replacing an existing file. No copying fallback is attempted by the adapter.
- Replacing an existing regular output requires `overwrite: true`, an input that identifies that same file, an explicit sheet allowlist, and state preconditions. The adapter rechecks file identity and modification metadata immediately before renaming the verified artifact into place, preserving ordinary permission bits (not ownership or ACLs).
- On write or read-back failure, only the private staging directory is cleaned up; an existing output is not deleted or truncated.
- There is no in-place append, mid-file checkpoint, lock, crash-durability guarantee, or retry of a partial ZIP. Use a trusted destination directory and exclude concurrent in-place edits before an explicit overwrite. A process interrupted before publication may leave a private staging directory; inspect the destination/receipt and only remove the adapter's abandoned staging files before retrying.

## Not implemented

Google Sheets `batchUpdate` timeout-after-partial-commit. Do not copy Sheets retry lore onto the file adapter.
