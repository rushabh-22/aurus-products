import { useState, useEffect, useRef } from 'react';
import styles from '@/styles/process-history.module.css';
import dynamic from 'next/dynamic';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faSearchPlus,
    faSearchMinus,
    faExpand,
    faCompress,
} from '@fortawesome/free-solid-svg-icons';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';

// Import PdfViewer dynamically with no SSR to avoid hydration issues
const PdfViewer = dynamic(
    () => import('@/components/documentVault/PdfViewer'),
    { ssr: false }
);

const FilePreview = ({ results }) => {
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isMounted, setIsMounted] = useState(false);
    const previewContainerRef = useRef(null);

    const toggleFullscreen = () => {
        if (!isFullscreen) {
            if (previewContainerRef.current.requestFullscreen) {
                previewContainerRef.current.requestFullscreen();
            } else if (previewContainerRef.current.webkitRequestFullscreen) {
                previewContainerRef.current.webkitRequestFullscreen();
            } else if (previewContainerRef.current.msRequestFullscreen) {
                previewContainerRef.current.msRequestFullscreen();
            }
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen();
            } else if (document.webkitExitFullscreen) {
                document.webkitExitFullscreen();
            } else if (document.msExitFullscreen) {
                document.msExitFullscreen();
            }
        }
        setIsFullscreen(!isFullscreen);
    };

    useEffect(() => {
        setIsMounted(true);
        const handleFullscreenChange = () => {
            setIsFullscreen(!!document.fullscreenElement);
        };

        document.addEventListener('fullscreenchange', handleFullscreenChange);
        document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
        document.addEventListener('mozfullscreenchange', handleFullscreenChange);
        document.addEventListener('MSFullscreenChange', handleFullscreenChange);

        return () => {
            document.removeEventListener('fullscreenchange', handleFullscreenChange);
            document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
            document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
            document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
        };
    }, []);

    // TODO: Update check function later based on final list of file formats
    // const isImage = results?.name && /\.(jpg|jpeg|png|gif|bmp|webp|svg)$/i.test(results.name);
    const isPDF = results?.name && /\.(pdf)$/i.test(results.name) || results.file.includes('.blob.');
    // console.log('FilePreview component mounted with results:', results);

    return (
        <div className={styles.previewContainer} ref={previewContainerRef}>
            {!isPDF && (
                <TransformWrapper
                    initialScale={1}
                    minScale={0.1}
                    maxScale={3}
                    pinch={true}
                    wheel={{ step: 0.1 }}
                    panning={{ disabled: false }}
                    zoomAnimation={{ animationType: "linear" }}
                    centerOnInit={true}
                    centerZoomedOut={true}
                    doubleClick={{ disabled: true }}
                    // onTransformed={(_, state) => {
                    // console.log('Transform state:', state);
                    // }}
                >
                    {({ zoomIn, zoomOut, resetTransform, state }) => (
                        <>
                            <div className={styles.zoomControls}>
                                <button onClick={() => zoomOut(0.1)} className={styles.zoomButton} title="Zoom Out">
                                    <FontAwesomeIcon icon={faSearchMinus} />
                                </button>
                                <button
                                    onClick={() => {
                                        // console.log('Reset clicked, current state:', state);
                                        resetTransform(300); // Add animation duration
                                    }}
                                    className={styles.zoomButton}
                                    title="Reset Zoom"
                                >
                                    Reset
                                </button>
                                <button onClick={() => zoomIn(0.1)} className={styles.zoomButton} title="Zoom In">
                                    <FontAwesomeIcon icon={faSearchPlus} />
                                </button>
                                <button onClick={toggleFullscreen} className={styles.zoomButton} title="Toggle Fullscreen">
                                    <FontAwesomeIcon icon={isFullscreen ? faCompress : faExpand} />
                                </button>
                            </div>
                            <TransformComponent>
                                <img
                                    src={results?.file}
                                    alt={results?.name}
                                    className={styles.previewContent}
                                    style={{ maxWidth: '100%', height: 'auto' }}
                                />
                            </TransformComponent>
                        </>
                    )}
                </TransformWrapper>
            )}
            {isPDF && isMounted && <PdfViewer file={results?.file} />}
            {isPDF && !isMounted && <div className={styles.loading}>Loading preview...</div>}
        </div>
    );
};

export default FilePreview;