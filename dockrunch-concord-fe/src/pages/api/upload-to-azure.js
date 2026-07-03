import { BlobServiceClient, StorageSharedKeyCredential } from "@azure/storage-blob";

const getAzureUploadConfig = () => {
    const accountName = process.env.AZURE_ACCOUNT_NAME || process.env.AZURE_BLOB_ACCOUNT_NAME;
    const accountKey = process.env.AZURE_ACCOUNT_KEY || process.env.AZURE_BLOB_ACCOUNT_KEY;
    const containerName = process.env.AZURE_CONTAINER || process.env.AZURE_BLOB_CONTAINER_NAME;
    const missing = [];

    if (!accountName) missing.push('AZURE_ACCOUNT_NAME');
    if (!accountKey) missing.push('AZURE_ACCOUNT_KEY');
    if (!containerName) missing.push('AZURE_CONTAINER');

    return { accountName, accountKey, containerName, missing };
};

export const config = {
    api: {
        bodyParser: {
            sizeLimit: '100mb',
        },
    },
};

export default async function handler(req, res) {
    if (req.method !== "POST") {
        return res.status(405).json({ error: "Method not allowed" });
    }

    try {
        const { fileName, fileType, data } = req.body;

        if (!fileName || !data) {
            return res.status(400).json({ error: "Missing fileName or data" });
        }

        const { accountName, accountKey, containerName, missing } = getAzureUploadConfig();

        if (missing.length > 0) {
            console.error("Missing Azure configuration:", missing.join(', '));
            return res.status(500).json({
                error: "Azure configuration incomplete",
                missing,
            });
        }

        const timestamp = Date.now();
        const cleanFileName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
        const blobName = `${timestamp}_${cleanFileName}`;

        const sharedKeyCredential = new StorageSharedKeyCredential(accountName, accountKey);
        const blobServiceClient = new BlobServiceClient(
            `https://${accountName}.blob.core.windows.net`,
            sharedKeyCredential
        );
        const containerClient = blobServiceClient.getContainerClient(containerName);
        const blockBlobClient = containerClient.getBlockBlobClient(blobName);

        const base64 = data.includes(',') ? data.split(',')[1] : data;
        const buffer = Buffer.from(base64, 'base64');

        await blockBlobClient.uploadData(buffer, {
            blobHTTPHeaders: {
                blobContentType: fileType || 'application/octet-stream',
            },
        });

        return res.status(200).json({ fileUrl: blockBlobClient.url, blobName });
    } catch (error) {
        console.error("Error uploading blob:", error);
        return res.status(500).json({ error: "Failed to upload blob" });
    }
}
