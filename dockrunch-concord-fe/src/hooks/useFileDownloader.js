import JSZip from 'jszip';

export default function useFileDownloader() {

    // Helper function to handle file downloads
    const handleDownload = async (url, filename) => {
        try {
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`Download failed: ${response.status}`);
            }
            const blob = await response.blob();
            const downloadUrl = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = downloadUrl;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            window.URL.revokeObjectURL(downloadUrl);
            document.body.removeChild(link);
        } catch (error) {
            console.error('Download failed:', error);
        }
    };

    const handleZipDownload = async (files, zipFilename = 'download.zip') => {
        try {
            const zip = new JSZip();

            // Download all files and add them to the zip
            const downloadPromises = files.map(async (file) => {
                try {
                    const response = await fetch(file.url);
                    if (!response.ok) {
                        throw new Error(`Failed to download ${file.name}: ${response.status}`);
                    }
                    const blob = await response.blob();
                    zip.file(file.name, blob);
                    // console.log(`Added ${file.name} to zip`);
                } catch (error) {
                    console.error(`Error downloading ${file.name}:`, error);
                    // Optionally add a text file with error info instead
                    zip.file(`${file.name}_ERROR.txt`, `Failed to download: ${error.message}`);
                }
            });

            // Wait for all downloads to complete
            await Promise.all(downloadPromises);

            // Generate the zip file
            console.log('Generating zip file...');
            const zipBlob = await zip.generateAsync({ type: 'blob' });

            // Create download link
            const downloadUrl = window.URL.createObjectURL(zipBlob);
            const link = document.createElement('a');
            link.href = downloadUrl;
            link.download = zipFilename;
            document.body.appendChild(link);
            link.click();

            // Cleanup
            window.URL.revokeObjectURL(downloadUrl);
            document.body.removeChild(link);

            console.log('Zip download completed successfully');
        } catch (error) {
            console.error('Zip download failed:', error);
        }
    };

    return {
        handleDownload,
        handleZipDownload
    };

}