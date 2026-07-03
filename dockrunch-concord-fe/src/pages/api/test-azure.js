// pages/api/test-azure.js
import { BlobServiceClient, StorageSharedKeyCredential } from "@azure/storage-blob";

export default async function handler(req, res) {
    try {
        const accountName = process.env.AZURE_ACCOUNT_NAME;
        const accountKey = process.env.AZURE_ACCOUNT_KEY;
        
        const sharedKeyCredential = new StorageSharedKeyCredential(accountName, accountKey);
        const blobServiceClient = new BlobServiceClient(
            `https://${accountName}.blob.core.windows.net`,
            sharedKeyCredential
        );

        // Try to list containers (this will fail if credentials are wrong)
        const containers = [];
        for await (const container of blobServiceClient.listContainers()) {
            containers.push(container.name);
        }

        res.status(200).json({ success: true, containers });
    } catch (error) {
        console.error("Azure test error:", error);
        res.status(500).json({ error: error.message });
    }
}