const CORTUS_API = process.env.NEXT_PUBLIC_CORTUS_API || 'http://localhost:5002';



export default async function handler(req,res) {
    try {
        if (req.method != 'GET') {
            return res.status(405).json({ message: 'Method not allowed' });
        }

        const { min_access_level, category } = req.query;

        const response = await fetch(`${CORTUS_API}/documents/list/?min_access_level=${min_access_level}&category=${category}`, {
            headers: {
                'Content-Type': 'application/json',
                'method': 'GET',
                'Authorization': req.headers.authorization,
            }
        });

        if (!response.ok) {
            const errorData = await response.text();
            return res.status(response.status).json({ message: 'Error from external API', error: errorData });
        }

        const data = await response.json();
        return res.status(response.status).json(data);
    } catch (error) {
        return res.status(500).json({ message: 'Internal server error', error: error.message });
    }
}