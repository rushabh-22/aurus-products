const CORTUS_API = process.env.NEXT_PUBLIC_CORTUS_API || 'http://localhost:5002';


export default async function handler(req, res) {
    try {
        if (req.method !== 'POST') {
            return res.status(405).json({ message: 'Method not allowed' });
        }

        const payload = req.body;
        // console.log(req.headers);
        const response = await fetch(`${CORTUS_API}/chat/query/`, {
            method: 'POST',
            headers: {
                'Authorization': req.headers.authorization,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });
        const data = await response.json();
        res.status(200).json(data);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Internal server error' });
    }
}