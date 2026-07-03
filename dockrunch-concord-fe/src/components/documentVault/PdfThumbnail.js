// components/PdfThumbnail.tsx
import React, { useMemo } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';
import styles from '@/styles/document-vault.module.css';


pdfjs.GlobalWorkerOptions.workerSrc =
    `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;


const PdfThumbnail = ({ fileUrl }) => {
    const options = useMemo(
        () => ({
            cMapUrl: '/cmaps/',
            standardFontDataUrl: '/standard_fonts/',
        }),
        []
    );

    return (
        <div className={styles.pdfThumbnailContainer} aria-label="PDF thumbnail">
            <Document
                file={{ url: fileUrl }}       // Works with remote URLs (needs CORS)
                options={options}
                loading={<div className={styles.thumbSkeleton} />}
                error={
                    <div className={styles.thumbError} role="img" aria-label="PDF preview unavailable">
                        {/* Fallback icon or text */}
                        PDF
                    </div>
                }
                onLoadError={(err) => {
                    // Optional: debug in dev
                    if (process.env.NODE_ENV !== 'production') console.warn('PDF load error:', err);
                }}
                onSourceError={(err) => {
                    if (process.env.NODE_ENV !== 'production') console.warn('PDF source error:', err);
                }}
            >
                <Page
                    pageNumber={1}
                    // width={width}
                    // height={height}
                    renderTextLayer={false}
                    renderAnnotationLayer={false}
                />
            </Document>
        </div>
    );
};

export default PdfThumbnail;
