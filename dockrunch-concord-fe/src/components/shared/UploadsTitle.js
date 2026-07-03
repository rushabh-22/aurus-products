import styles from '@/styles/1003.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCloudUploadAlt, faCoins, faShieldAlt } from '@fortawesome/free-solid-svg-icons';
import {
  ShieldCheck,
  Coins,
  Files,
  LoaderCircle,
  UploadCloud,
  Trash2,
  HandCoins,
  LucideToolCase,
  CloudCog,
} from "lucide-react";
const UploadsTitle = ({
    previews = [],
    uploading,
    estimatedCredits,
    estimatingCredits,
    handleClearAll,
    handleUploadAndProcess,
    estimateError
}) => {
    if (previews.length === 0) return null;

    const totalFiles = previews.length;
    const statusCounts = previews.reduce((acc, preview) => {
        const current = (preview?.status || 'pending').toLowerCase();
        if (current === 'complete') acc.complete += 1;
        else if (current === 'error') acc.error += 1;
        else if (current === 'uploading') acc.uploading += 1;
        else if (current === 'processing') acc.processing += 1;
        else acc.pending += 1;
        return acc;
    }, {
        pending: 0,
        uploading: 0,
        processing: 0,
        complete: 0,
        error: 0
    });

    const isBusy = Boolean(uploading) || statusCounts.uploading > 0 || statusCounts.processing > 0;
    const statusLabel = isBusy
        ? 'Processing in progress'
        : statusCounts.error > 0
            ? 'Completed with issues'
            : 'Ready to process';

    const statusClass = isBusy
        ? styles.uploadStatusBusy
        : statusCounts.error > 0
            ? styles.uploadStatusWarning
            : styles.uploadStatusReady;

    const creditValue = estimatingCredits
        ? 'Calculating...'
        : typeof estimatedCredits === 'number'
            ? `${estimatedCredits} credit${estimatedCredits === 1 ? '' : 's'}`
            : '--';

    const canShowActions = Boolean(handleUploadAndProcess) || Boolean(handleClearAll);

    return (
        // <div className={styles.uploadsHeader}>
        //     <div className={styles.uploadsMetaGrid}>
        //         <div className={styles.uploadsMetaCard}>
        //             <span className={styles.uploadsMetaLabel}>Queue</span>
        //             <span className={styles.uploadsMetaValue}>{totalFiles} file{totalFiles === 1 ? '' : 's'}</span>
        //         </div>
        //         <div className={styles.uploadsMetaCard}>
        //             <span className={styles.uploadsMetaLabel}>Estimated Credits</span>
        //             <span className={styles.uploadsMetaValue}>{creditValue}</span>
        //         </div>
        //         <div className={styles.uploadsMetaCard}>
        //             <span className={styles.uploadsMetaLabel}>System Status</span>
        //             <span className={`${styles.uploadStatusPill} ${statusClass}`}>{statusLabel}</span>
        //         </div>
        //     </div>

        //     <div className={styles.uploadsHintRow}>
        //         <div className={styles.uploadsHintItem}>
        //             <FontAwesomeIcon icon={faCoins} />
        //             <span>Images: 1 credit each. PDFs: 1 credit per 5 pages.</span>
        //         </div>
        //         <div className={styles.uploadsHintItem}>
        //             <FontAwesomeIcon icon={faShieldAlt} />
        //             <span>System: Azure AI OCR with document extraction workflow.</span>
        //         </div>
        //     </div>

        //     {estimateError ? (
        //         <div className={styles.uploadsError}>{estimateError}</div>
        //     ) : null}

        //     {canShowActions ? (
        //         <div className={styles.uploadsActionRow}>
        //             {handleClearAll && totalFiles > 0 && !uploading ? (
        //                 <button
        //                     className='text-sm font-medium px-2 py-1.5 rounded-md text-white bg-red-600 hover:bg-red-700 disabled:bg-red-300 flex items-center gap-2'
        //                     onClick={handleClearAll}
        //                 >
        //                     Clear All
        //                 </button>
        //             ) : null}

        //             {handleUploadAndProcess ? (
        //                 <button
        //                     className='text-[16px] font-medium px-2 py-1.5 rounded-md text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 flex items-center gap-2'
        //                     onClick={handleUploadAndProcess}
        //                     disabled={uploading || totalFiles === 0 || Boolean(estimateError)}
        //                     title={estimateError || ''}
        //                 >
        //                     <FontAwesomeIcon icon={faCloudUploadAlt} className='text-sm' />
        //                     Process Document{totalFiles === 1 ? '' : 's'}
        //                 </button>
        //             ) : null}
        //         </div>
        //     ) : null}
        // </div>
        <div className="w-full flex flex-col gap-1 bg-bg-page">

  {/* TOP CARD */}
  <div
    className="
      w-full
      flex flex-col p-0
      border border-border-color
     rounded-xl
      shadow-[0_8px_30px_rgba(0,0,0,0.04)]
      overflow-hidden
    "
  >

    {/* STATS , border-l-4 border-border-color */}

    {/* <div className="grid grid-cols-3 p-2 divide-x divide-border-color justify-evenly">

      <div className="flex items-center gap-2 p-1 pl-4">
        <div
          className="
           w-9 h-9 rounded-lg bg-bg-secondary  p-1.5
            flex flex-row items-center justify-center
          "
        >
          <Files className="w-7 h-7 text-bg-newP" />
        </div>

        <div className="flex flex-col gap-0">
          <span className="text-[11px] uppercase  font-bold text-text-secondary">
            Queue
          </span>

          <span className="text-[18px] font-bold text-text-primary">
            {totalFiles} files
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 p-1 pl-4">
        <div
          className="
          w-9 h-9 rounded-lg bg-bg-secondary  p-1.5
            flex flex-row items-center justify-center
          "
        >
          <Coins className="w-7 h-7 text-bg-newP" />
        </div>

        <div className="flex flex-col">
          <span className="text-[11px] uppercase  font-bold text-text-secondary">
            Estimated Credits
          </span>

          <span className="text-[18px] font-bold text-text-primary">
            {creditValue}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 p-1 pl-4">
        <div
          className="
          w-9 h-9 rounded-lg bg-bg-secondary  p-1.5
            flex flex-row items-center justify-center
          "
        >
          <CloudCog className="w-7 h-7 text-bg-newP" />
        </div>

        <div className="flex flex-col gap-0">
          <span className="text-[11px] uppercase tracking-wide font-bold text-text-secondary">
            System Status
          </span>

          <div
            className={`
              w-fit
              text-sm font-semibold
              ${
                statusLabel === "Ready to process"
                  ? " bg-success-light py-0.5 px-1.5 rounded-md text-success"
                  : " bg-bg-newP py-0.5 px-1.5 rounded-md text-bg-newS"
              }
            `}
          >
            {statusLabel}
          </div>
        </div>
      </div>
    </div> */}

    {/* INFO ROW */}
   {/* <div
  className="
    w-full
    border-t border-border-color
    flex flex-wrap items-stretch
    gap-3



    px-4 py-2

    shadow-sm
  "
>

  <div
    className="
      flex-1 min-w-[260px]

      flex items-center gap-3

      rounded-xl
      bg-bg-main

      border border-border-color

      px-3 py-2

      transition-all duration-300
      hover:shadow-md
      hover:-translate-y-0.5
    "
  >
    <div
      className="
        shrink-0

        w-11 h-11
        rounded-xl

        bg-bg-newP

        flex items-center justify-center
      "
    >
      <HandCoins className="w-5 h-5 text-bg-newS" />
    </div>

    <div className="flex flex-col leading-tight">
      <span className="text-sm font-semibold text-text-primary">
        Credit Usage
      </span>

      <span className="text-xs font-bold text-text-secondary mt-1">
        Images: 1 credit each
      </span>

      <span className="text-xs font-bold text-text-secondary">
        PDFs: 1 credit per 5 pages
      </span>
    </div>
  </div>

  <div
    className="
      flex-1 min-w-[260px]

      flex items-center gap-3

      rounded-xl
      bg-bg-main

      border border-border-color

      px-3 py-2

      transition-all duration-300
      hover:shadow-md
      hover:-translate-y-0.5
    "
  >
    <div
      className="
         shrink-0

        w-11 h-11
        rounded-xl

        bg-bg-newP

        flex items-center justify-center
      "
    >
      <ShieldCheck className="w-5 h-5 text-bg-newS" />
    </div>

    <div className="flex flex-col leading-tight">
      <span className="text-sm font-semibold text-text-primary">
        Secure Processing
      </span>

      <span className="text-xs font-bold text-text-secondary mt-1">
        Azure AI OCR workflow
      </span>

      <span className="text-xs font-bold text-text-secondary">
        256-bit AES encryption enabled
      </span>
    </div>
  </div>

</div> */}

    {/* ACTIONS */}
    {canShowActions && (
      <div className="flex items-center justify-between py-2 px-4">

        {/* CLEAR */}
        {handleClearAll && totalFiles > 0 && !uploading ? (
          <button
            onClick={handleClearAll}
            className="
              flex items-center gap-2

              px-3 py-2
              rounded-md

              border border-red-200
              bg-danger-light

              text-danger
              font-semibold
              text-md
              hover:bg-danger-light
              transition-all duration-300
            "
          >
            <Trash2 className="w-4 h-4" />
            Clear All
          </button>
        ) : (
          <div />
        )}

        {/* PROCESS */}
        {handleUploadAndProcess && (
          <button
            onClick={handleUploadAndProcess}
            disabled={
              uploading ||
              totalFiles === 0 ||
              Boolean(estimateError)
            }
            className="
              flex items-center gap-3

              px-3 py-2
              rounded-md

              bg-bg-newP

              text-bg-primary
              font-semibold
              text-md

              shadow-lg shadow-blue-500/20

              hover:scale-[1.02]
              hover:shadow-blue-500/30

              active:scale-[0.98]

              transition-all duration-300

              disabled:opacity-50
              disabled:cursor-not-allowed
            "
          >
            {uploading ? (
              <LoaderCircle className="w-5 h-5 animate-spin" />
            ) : (
              <UploadCloud className="w-5 h-5" />
            )}

            Process Document{totalFiles === 1 ? "" : "s"}
          </button>
        )}
      </div>
    )}
  </div>

  {/* ERROR */}
  {estimateError && (
    <div
      className="
        w-full rounded-2xl
        border border-red-200
        bg-red-50
        px-4 py-3

        text-sm font-medium
        text-red-600
      "
    >
      {estimateError}
    </div>
  )}
</div>
    )
}

export default UploadsTitle
