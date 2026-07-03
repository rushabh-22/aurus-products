import { Eye, FileText, Inbox, RotateCcw, Search, UploadCloud, X } from "lucide-react";
import { useRef, useState } from "react";

import { canReviewQa } from "../../auth/rbac";
import { PageHeadline } from "../../components/common/PageHeadline";
import { StatusPill } from "../../components/common/StatusPill";
import { DocumentViewModal } from "./DocumentViewModal";
import type { ProvenzaCase, ProvenzaDashboard, ProvenzaDocument, ProvenzaUploadRequest, SessionPayload } from "../../types";
import { formatDate, statusLabel } from "../../utils/format";

type UploadDotState = "queued" | "processing" | "done-pass" | "done-warn" | "done-fail" | "upload-failed";

type UploadProgressEvent = {
  index: number;
  file: File;
  status: UploadDotState;
  document?: ProvenzaDocument;
  error?: string;
};

type IngestionPageProps = {
  dashboard: ProvenzaDashboard;
  session: SessionPayload;
  loading: boolean;
  onUpload: (payload: ProvenzaUploadRequest) => Promise<void>;
  onImageUpload: (
    files: File[],
    payload: Pick<ProvenzaUploadRequest, "name" | "title" | "external_ref">,
    onProgress?: (event: UploadProgressEvent) => void,
  ) => Promise<void>;
  onRun: () => void;
  onResetUploads: () => Promise<void>;
  onSelect: (caseId: string) => void;
};

export function IngestionPage({
  dashboard,
  session,
  loading,
  onUpload,
  onImageUpload,
  onRun,
  onResetUploads,
  onSelect,
}: IngestionPageProps) {
  const metrics = dashboard.metrics;
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [fileError, setFileError] = useState("");
  const [activeDocumentId, setActiveDocumentId] = useState<string>("");
  const [uploadProgress, setUploadProgress] = useState<UploadDotState[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadForm, setUploadForm] = useState<ProvenzaUploadRequest>({
    name: "provenza-intake.pdf",
    title: "Provenza Intake Document",
    file_url: "",
    external_ref: "",
    file_format: "pdf",
  });
  const activeDocument = dashboard.documents.find((item) => item.id === activeDocumentId) || null;
  const selectedFileCount = selectedFiles.length;
  const selectedFileSummary =
    selectedFileCount === 1 ? selectedFiles[0].name : selectedFileCount > 1 ? `${selectedFileCount} documents selected` : "";
  const selectedFileBytes = selectedFiles.reduce((total, file) => total + file.size, 0);
  const uploadDots = selectedFiles.map((file, index) => ({
    file,
    status: uploadProgress[index] || "queued",
  }));
  const activeUploadCount = uploadDots.filter((item) => item.status === "processing").length;
  const processedUploadCount = uploadDots.filter((item) => item.status.startsWith("done")).length;
  const attentionUploadCount = uploadDots.filter((item) => item.status === "done-fail").length;
  const failedUploadCount = uploadDots.filter((item) => item.status === "upload-failed").length;
  const uploadRunTitle =
    activeUploadCount > 0
      ? "Uploading batch"
      : failedUploadCount > 0
        ? "Upload issue"
        : attentionUploadCount > 0
          ? "Needs review"
        : processedUploadCount > 0 && processedUploadCount === selectedFiles.length
          ? "Processed batch"
          : "Ready to process";
  const uploadRunState =
    activeUploadCount > 0
      ? `${activeUploadCount} in flight`
      : processedUploadCount > 0
        ? `${processedUploadCount} / ${selectedFiles.length} done`
        : "queued";
  const canModifyQueue = canReviewQa(session);
  const hasUploadedDocuments = dashboard.documents.length > 0;

  function confirmResetUploads() {
    if (!hasUploadedDocuments) return;
    const confirmed = window.confirm("Reset all uploaded documents in this workspace?");
    if (confirmed) {
      void onResetUploads();
    }
  }

  function isAcceptedUpload(file: File) {
    const fileName = file.name.toLowerCase();
    const contentType = file.type.toLowerCase();
    return contentType.startsWith("image/") || contentType === "application/pdf" || fileName.endsWith(".pdf");
  }

  function applySelectedFiles(files: File[]) {
    const acceptedFiles = files.filter(isAcceptedUpload);
    setFileError(
      files.length > 0 && acceptedFiles.length === 0
        ? "Drop PDF or image files only."
        : acceptedFiles.length < files.length
          ? "Some files were skipped. PDF and image files only."
          : "",
    );
    setSelectedFiles(acceptedFiles);
    setUploadProgress(acceptedFiles.map(() => "queued"));
    if (acceptedFiles.length === 0) return;

    const file = acceptedFiles[0];
    const extension = file.name.includes(".")
      ? file.name.split(".").pop()?.replace(/[^a-z0-9]/gi, "").toLowerCase()
      : "";

    setUploadForm((current) => ({
      ...current,
      name: acceptedFiles.length === 1 ? file.name : `${acceptedFiles.length} documents selected`,
      title: current.title || file.name,
      file_format: acceptedFiles.length === 1 ? extension || current.file_format : current.file_format,
    }));
  }

  function clearSelectedFiles() {
    setSelectedFiles([]);
    setUploadProgress([]);
    setFileError("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleUploadProgress(event: UploadProgressEvent) {
    setUploadProgress((current) => {
      const next = selectedFiles.map((_, index) => current[index] || "queued");
      next[event.index] = event.status;
      return next;
    });
  }

  return (
    <>
      <PageHeadline
        eyebrow="Fax Automation - Prior Authorization - St. Luke's"
        title="Ingestion queue"
        subtitle="Queue, classify, extract, validate, and reconcile prior authorization fax documents."
        action={
          <div className="headline-actions">
            <button
              type="button"
              className="secondary-btn danger inline"
              onClick={confirmResetUploads}
              disabled={loading || !canModifyQueue || !hasUploadedDocuments}
            >
              <RotateCcw size={14} />
              Reset Uploads
            </button>
            <button type="button" className="primary-btn inline" onClick={onRun} disabled={loading || !canModifyQueue}>
              <FileText size={14} />
              Run Demo Pipeline
            </button>
          </div>
        }
      />
      <form
        className="upload-panel"
        onSubmit={(event) => {
          event.preventDefault();
          if (selectedFiles.length > 0) {
            setUploadProgress(selectedFiles.map(() => "queued"));
            void onImageUpload(selectedFiles, {
              name: selectedFiles.length === 1 ? uploadForm.name || selectedFiles[0].name : "",
              title: uploadForm.title || uploadForm.name || selectedFiles[0].name,
              external_ref: uploadForm.external_ref || "",
            }, handleUploadProgress);
            return;
          }
          void onUpload(uploadForm);
        }}
      >
        <div className="upload-main">
          <label
            className={`drop-zone ${dragActive ? "is-dragging" : ""} ${selectedFiles.length > 0 ? "has-file" : ""} ${fileError ? "is-invalid" : ""}`}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              fileInputRef.current?.click();
            }}
            onDragEnter={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "copy";
              setDragActive(true);
            }}
            onDragLeave={(event) => {
              event.preventDefault();
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              setDragActive(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setDragActive(false);
              applySelectedFiles(Array.from(event.dataTransfer.files || []));
            }}
          >
            <span className="drop-zone-icon">
              <UploadCloud size={17} />
            </span>
            <span className="drop-zone-copy">
              <strong>{selectedFileSummary || "Drop intake documents"}</strong>
              <small>{fileError || "PA forms, EOBs, insurance cards, PDFs, and images."}</small>
            </span>
            <span className="drop-zone-meter" aria-label={`${selectedFileCount} selected documents`}>
              <b>{selectedFileCount}</b>
              <span>docs</span>
            </span>
            <input
              ref={fileInputRef}
              className="drop-zone-input"
              type="file"
              accept="image/*,.pdf"
              multiple
              onChange={(event) => {
                applySelectedFiles(Array.from(event.target.files || []));
              }}
            />
            {selectedFiles.length > 0 && (
              <button
                type="button"
                className="drop-zone-clear"
                aria-label="Clear selected documents"
                onClick={(event) => {
                  event.preventDefault();
                  clearSelectedFiles();
                }}
              >
                <X size={14} />
              </button>
            )}
          </label>
          <label>
            <span>Document URL</span>
            <input
              value={uploadForm.file_url}
              onChange={(event) => setUploadForm({ ...uploadForm, file_url: event.target.value })}
              placeholder="https://..."
              required={selectedFiles.length === 0}
            />
          </label>
          <label>
            <span>Document Name</span>
            <input
              value={uploadForm.name}
              onChange={(event) => setUploadForm({ ...uploadForm, name: event.target.value })}
              disabled={selectedFiles.length > 1}
              required
            />
          </label>
          <label>
            <span>PA Reference</span>
            <input
              value={uploadForm.external_ref || ""}
              onChange={(event) => setUploadForm({ ...uploadForm, external_ref: event.target.value })}
              placeholder="optional"
            />
          </label>
        </div>
        <button className="primary-btn upload-btn" disabled={loading || !canModifyQueue}>
          <UploadCloud size={14} />
          {selectedFiles.length > 1 ? `Process ${selectedFiles.length} Documents` : "Process Document"}
        </button>
      </form>
      {selectedFiles.length > 0 && (
        <div className={`upload-run-card ${activeUploadCount > 0 ? "is-processing" : ""}`}>
          <div className="upload-run-head">
            <div>
              <strong>{uploadRunTitle}</strong>
              <span>{selectedFiles.length} documents · {formatFileSize(selectedFileBytes)}</span>
            </div>
            <div className="upload-run-count">
              <b>{selectedFiles.length}</b>
              <span>{uploadRunState}</span>
            </div>
          </div>
          <div className="upload-run-dots" aria-label={`${selectedFiles.length} document progress dots`}>
            {uploadDots.map(({ file, status }, index) => (
              <span
                key={`${file.name}-${file.size}-${index}`}
                className={`upload-run-dot ${status}`}
                title={`${file.name} · ${uploadDotLabel(status)}`}
              />
            ))}
          </div>
          <div className="upload-run-legend" aria-label="Upload progress dot legend">
            <span><i className="upload-run-dot queued" />Queued</span>
            <span><i className="upload-run-dot processing" />Uploading</span>
            <span><i className="upload-run-dot done-pass" />Processed</span>
            <span><i className="upload-run-dot done-warn" />Review needed</span>
            <span><i className="upload-run-dot done-fail" />Needs attention</span>
            <span><i className="upload-run-dot upload-failed" />Upload failed</span>
          </div>
          <div className="upload-file-list" aria-label="Selected upload files">
            {uploadDots.map(({ file, status }, index) => (
              <div className="upload-file-row" key={`${file.name}-${file.size}-${index}`} title={file.name}>
                <FileText size={14} />
                <span>{file.name}</span>
                <small>
                  {uploadDotLabel(status)} · {formatFileSize(file.size)}
                </small>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="source-grid">
        {[
          ["Main Fax", metrics.document_count, "connected"],
          ["Email Drop", 0, "ready"],
          ["SFTP", 0, "ready"],
          ["Manual Upload", 0, "ready"],
        ].map(([label, count, state]) => (
          <div className="source-card" key={String(label)}>
            <div className="src-check" />
            <div>
              <h3>{label}</h3>
              <p>{state}</p>
              <span>{count} queued</span>
            </div>
          </div>
        ))}
      </div>
      <div className="pipeline-card">
        {[
          ["Received", metrics.document_count],
          ["Extracted", metrics.case_count],
          ["QA Review", metrics.qa_review],
          ["QA Approved", metrics.qa_approved],
          ["Cerner", metrics.cerner_queue],
          ["Closed", metrics.approved + metrics.denied],
        ].map(([label, count]) => (
          <div className="stage-cell" key={String(label)}>
            <strong>{count}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <DocumentTable documents={dashboard.documents} onOpenDocument={setActiveDocumentId} />
      <CaseTable cases={dashboard.cases} documentCount={dashboard.documents.length} onSelect={onSelect} />
      <DocumentViewModal
        opened={Boolean(activeDocument)}
        document={activeDocument}
        documents={dashboard.documents}
        onClose={() => setActiveDocumentId("")}
        onChangeDocument={setActiveDocumentId}
      />
    </>
  );
}

function formatFileSize(bytes: number) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function uploadDotLabel(status: UploadDotState) {
  if (status === "processing") return "Uploading";
  if (status === "done-pass") return "Processed";
  if (status === "done-warn") return "Review needed";
  if (status === "done-fail") return "Needs attention";
  if (status === "upload-failed") return "Upload failed";
  return "Queued";
}

function documentDotClass(document: ProvenzaDocument) {
  const status = String(document.status || "").toLowerCase();
  const validation = String(document.validated_status || "").toLowerCase();
  if (status === "error" || status === "failed" || status === "quarantined" || validation === "rejected") return "done-fail";
  if (status === "completed" && validation === "approved") return "done-pass";
  if (status === "completed") return "done-warn";
  if (status === "processing") return "processing";
  return "queued";
}

function DocumentTable({
  documents,
  onOpenDocument,
}: {
  documents: ProvenzaDocument[];
  onOpenDocument: (documentId: string) => void;
}) {
  if (documents.length === 0) return null;

  return (
    <div className="document-strip">
      <div className="table-ctrl">
        <div className="ctl-group">
          <UploadCloud size={14} />
          <span>{documents.length} intake documents</span>
        </div>
        <div className="document-dot-counter" aria-label={`${documents.length} uploaded document status dots`}>
          {documents.map((document) => (
            <span
              key={document.id}
              className={`upload-run-dot ${documentDotClass(document)}`}
              title={`${document.name} · ${statusLabel(document.status)}`}
            />
          ))}
        </div>
      </div>
      <div className="doc-head">
        <span>Name</span>
        <span>Type</span>
        <span>Processing</span>
        <span>Validation</span>
        <span>Updated</span>
        <span>Extraction</span>
      </div>
      {documents.slice(0, 6).map((item) => {
        const extracted =
          item.extracted_payload && Object.keys(item.extracted_payload).length > 0 ? item.extracted_payload : null;

        return (
          <div className="doc-entry" key={item.id}>
            <div className="doc-row">
              <span className="doc-id">{item.name}</span>
              <span>{item.document_type_name || "Classifying"}</span>
              <StatusPill tone={item.status}>{statusLabel(item.status)}</StatusPill>
              <StatusPill tone={item.validated_status}>{statusLabel(item.validated_status)}</StatusPill>
              <span>{formatDate(item.updated_at)}</span>
              {extracted ? (
                <button className="table-link-btn" onClick={() => onOpenDocument(item.id)}>
                  <Eye size={13} />
                  View
                </button>
              ) : (
                <span>-</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CaseTable({
  cases,
  documentCount,
  onSelect,
}: {
  cases: ProvenzaCase[];
  documentCount: number;
  onSelect: (caseId: string) => void;
}) {
  if (cases.length === 0) {
    const hasDocuments = documentCount > 0;
    return (
      <div className="queue-wrap empty">
        <Inbox size={30} />
        <h3>{hasDocuments ? "No prior authorization cases yet" : "No Provenza documents yet"}</h3>
        <p>
          {hasDocuments
            ? "Uploaded intake documents are available above, but no document has been classified as a prior authorization case."
            : "Submit a document URL or run the demo pipeline to create a processed prior authorization case."}
        </p>
      </div>
    );
  }

  return (
    <div className="queue-wrap">
      <div className="table-ctrl">
        <div className="ctl-group">
          <Search size={14} />
          <span>{cases.length} case records</span>
        </div>
      </div>
      <div className="q-head">
        <span>PA Ref</span>
        <span>Patient</span>
        <span>Payer</span>
        <span>Request</span>
        <span>Status</span>
        <span>Recon</span>
        <span>Updated</span>
      </div>
      {cases.map((item) => (
        <button className="q-row" key={item.id} onClick={() => onSelect(item.id)}>
          <span className="doc-id">{item.pa_reference || "Unassigned"}</span>
          <span>{item.patient_name || "-"}</span>
          <span>{item.payer_name || "-"}</span>
          <span>{item.requested_service || "-"}</span>
          <StatusPill tone={item.validation_status}>{statusLabel(item.status)}</StatusPill>
          <StatusPill tone={item.reconciliation_status}>{statusLabel(item.reconciliation_status)}</StatusPill>
          <span>{formatDate(item.updated_at)}</span>
        </button>
      ))}
    </div>
  );
}
