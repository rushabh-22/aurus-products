export default async function handler(req, res) {
    if (req.method !== 'GET') {
        return res.status(405).json({ message: 'Method not allowed' });
    }

    try {
        const { id } = req.query; // Extract the id from the dynamic route

        if (!id) {
            return res.status(400).json({ message: 'Document ID is required' });
        }

        // Use the SCANBOT token for authentication
        const token = process.env.NEXT_PUBLIC_SCANBOT_TOKEN || '';

        // Fetch the specific document from the external URL server-side
        const response = await fetch(`https://scanbotdemo.p3idtech.com/api/scanners/history/${id}`, {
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

        // Parse the JSON response from the external API
        const document = await response.json();

        // Set appropriate headers for the client
        res.setHeader('Cache-Control', 'private, max-age=3600'); // Cache for 1 hour
        res.setHeader('Access-Control-Allow-Origin', '*'); // Allow CORS for this endpoint

        // Send the documents as JSON
        res.status(200).json(document);

    } catch (error) {
        console.error('Document proxy error:', error);
        res.status(500).json({ message: 'Internal server error' });
    }
}