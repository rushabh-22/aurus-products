export default async function handler(req, res) {
    if (req.method !== 'GET') {
        return res.status(405).json({ message: 'Method not allowed' });
    }

    const { url } = req.query;

    if (!url) {
        return res.status(400).json({ message: 'Document URL is required' });
    }

    try {
        // Use the SCANBOT token for authentication
        const token = process.env.NEXT_PUBLIC_SCANBOT_TOKEN || '1234567890';

        // Fetch the document from the external URL server-side (no CORS issues)
        const response = await fetch(decodeURIComponent(url), {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
                'User-Agent': 'DoKrunch-Frontend/1.0'
            }
        });

        if (!response.ok) {
            return res.status(response.status).json({
                message: `Failed to fetch document: ${response.statusText}`
            });
        }

        // Get content type and content
        const contentType = response.headers.get('content-type') || 'application/pdf';
        const buffer = await response.arrayBuffer();

        // Set appropriate headers for the client
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'private, max-age=3600'); // Cache for 1 hour
        res.setHeader('Access-Control-Allow-Origin', '*'); // Allow CORS for this endpoint

        // Send the document
        res.send(Buffer.from(buffer));

    } catch (error) {
        console.error('Document proxy error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
} 