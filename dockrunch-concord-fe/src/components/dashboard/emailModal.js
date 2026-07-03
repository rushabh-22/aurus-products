import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { TextInput, Textarea, Button, Group, Paper, Stack, Text } from '@mantine/core';
import { useResults } from '@/context/ResultsContext';
import { useAuth } from '@/context/AuthContext';
import DraggableModal from '@/components/shared/DraggableModal';
import useLoanValidationMessage from '@/hooks/useLoanValidationMessage';
import { inter } from '@/utils/fonts';
import { API } from '@/utils/API';
// import { roleNames } from '@/utils/lib';

const EmailModal = ({ loan, onClose }) => {

    const { selectedLoan, results } = useResults();
    const { user } = useAuth();
    const generateMessage = useLoanValidationMessage();
    const defaultSubject = `Your Loan Application - ${loan.loan_id}`;
    const [subject, setSubject] = useState(defaultSubject);
    const [message, setMessage] = useState(generateMessage(`${user.first_name} ${user.last_name}`, loan, results, selectedLoan));
    const [hasEdited, setHasEdited] = useState(false);
    const [hasEditedSubject, setHasEditedSubject] = useState(false);
    const [recipients, setRecipients] = useState([]);
    const [loadingRecipients, setLoadingRecipients] = useState(false);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    useEffect(() => {
        if (!hasEdited) {
            setMessage(generateMessage(`${user.first_name} ${user.last_name}`, loan, results, selectedLoan));
        }
    }, [results, selectedLoan, loan, user, generateMessage, hasEdited]);

    useEffect(() => {
        if (!hasEditedSubject) {
            setSubject(defaultSubject);
        }
    }, [defaultSubject, hasEditedSubject]);

    useEffect(() => {
        let alive = true;
        const fetchRecipients = async () => {
            setLoadingRecipients(true);
            try {
                const response = await API.get('/notifications/recipients/');
                if (!alive) return;
                setRecipients(response.data?.recipients || []);
            } catch {
                if (!alive) return;
                setRecipients([]);
            } finally {
                if (alive) setLoadingRecipients(false);
            }
        };
        fetchRecipients();
        return () => {
            alive = false;
        };
    }, []);

    const normalize = (value = '') => value.toString().trim().toLowerCase();

    const primaryBorrower = (loan?.all_borrowers || []).find(
        (borrower) => borrower?.role === 'primary_borrower'
    );
    const borrowerInfo = primaryBorrower?.borrower_info?.['borrower-info'] || primaryBorrower?.borrower_info || {};
    const applicantName = (
        borrowerInfo?.fullName ||
        primaryBorrower?.name ||
        loan?.name ||
        ''
    ).trim();
    const applicantEmail = normalize(
        borrowerInfo?.email ||
        primaryBorrower?.email ||
        loan?.email ||
        ''
    );
    const applicantUserId = Number(
        loan?.applicant_id ||
        loan?.loan_applicant_id ||
        loan?.user_id ||
        loan?.user?.id ||
        0
    );

    const matchedRecipient = (() => {
        const loanApplicantRecipients = recipients.filter((recipient) =>
            (recipient?.role || []).includes('loan_applicant')
        );

        if (applicantUserId) {
            const byId = loanApplicantRecipients.find((recipient) => Number(recipient.id) === applicantUserId);
            if (byId) return byId;
        }

        if (applicantEmail) {
            const byEmail = loanApplicantRecipients.find((recipient) => normalize(recipient.email) === applicantEmail);
            if (byEmail) return byEmail;
        }

        if (applicantName) {
            const normalizedApplicantName = normalize(applicantName);
            const byName = loanApplicantRecipients.find((recipient) => {
                const recipientName = normalize(recipient.name);
                return recipientName === normalizedApplicantName ||
                    recipientName.includes(normalizedApplicantName) ||
                    normalizedApplicantName.includes(recipientName);
            });
            if (byName) return byName;
        }

        return null;
    })();

    const handleSend = async () => {
        if (sending) return;
        const trimmedSubject = subject.trim();
        const trimmedMessage = message.trim();

        if (!trimmedSubject) {
            setError('Please add a subject before sending.');
            setSuccess('');
            return;
        }
        if (!trimmedMessage) {
            setError('Please add a message before sending.');
            setSuccess('');
            return;
        }
        if (!matchedRecipient?.id) {
            setError('Unable to find this loan applicant in notification recipients.');
            setSuccess('');
            return;
        }

        setSending(true);
        setError('');
        setSuccess('');
        try {
            const composedMessage = `Subject: ${trimmedSubject}\n\n${trimmedMessage}`;
            await API.post('/notifications/send/', {
                recipient_id: Number(matchedRecipient.id),
                message: composedMessage,
            });
            setSuccess(`Notification sent to ${matchedRecipient.name || matchedRecipient.email}.`);
            setTimeout(() => onClose(), 900);
        } catch (sendError) {
            setError(sendError?.response?.data?.error || 'Failed to send message. Please try again.');
        } finally {
            setSending(false);
        }
    };

    return (
        <DraggableModal
            title="Email borrower"
            onClose={onClose}
            initialSize={{ width: 820, height: 620 }}
            className={inter.className}
        >
            <div className="p-2">
                <Stack spacing="lg">
                    {/* <Group position="apart" align="flex-start" spacing="sm">
                        <Group spacing="sm" align="center">
                            <ThemeIcon radius="xl" size="lg" variant="light" color="blue">
                                <Mail size={18} />
                            </ThemeIcon>
                            <div>
                                <Text weight={800} size="lg">Email borrower</Text>
                                <Text size="sm" color="dimmed">Send a structured notification to the applicant via Aurus.</Text>
                            </div>
                        </Group>
                    </Group> */}

                    <Paper radius="sm" shadow="xs" p="md" withBorder>
                        <Stack spacing="md">
                            <Text size="sm" weight={700} transform="uppercase">
                                Subject
                            </Text>
                            <TextInput
                                value={subject}
                                onChange={(event) => {
                                    setSubject(event.currentTarget.value);
                                    setHasEditedSubject(true);
                                }}
                                radius="lg"
                                size="md"
                            />

                            <Text size="sm" weight={700} transform="uppercase">
                                Message
                            </Text>
                            <Textarea
                                value={message}
                                onChange={(event) => {
                                    setMessage(event.currentTarget.value);
                                    setHasEdited(true);
                                }}
                                minRows={12}
                                maxRows={18}
                                autosize
                                radius="lg"
                                size="md"
                            />
                            <Text size="xs" color="dimmed" align="right">
                                {message.length} characters
                            </Text>
                        </Stack>
                    </Paper>

                    <Paper radius="lg" shadow="xs" p="md" withBorder>
                        <Text size="sm" color="dimmed" mb={6}>
                            This sends a direct, one-to-one in-system notification to the loan applicant using the same notification flow as the notification panel.
                        </Text>
                        <Text size="sm" color="dimmed">
                            Recipient: {loadingRecipients ? 'Resolving applicant...' : (matchedRecipient?.name || matchedRecipient?.email || 'Not matched')}
                        </Text>
                        {error && (
                            <Text size="sm" color="red" mt={8}>{error}</Text>
                        )}
                        {success && (
                            <Text size="sm" color="green" mt={8}>{success}</Text>
                        )}
                    </Paper>

                    <Group position="right" spacing="md">
                        <Button variant="outline" color="gray" radius="xl" size="md" onClick={onClose}>
                            Cancel
                        </Button>
                        <Button
                            radius="xl"
                            size="md"
                            leftIcon={<Send size={16} />}
                            onClick={handleSend}
                            loading={sending}
                            disabled={loadingRecipients || !matchedRecipient?.id}
                        >
                            Send Email
                        </Button>
                    </Group>
                </Stack>
            </div>
        </DraggableModal>
    )
}

export default EmailModal;  
