import { useState, useRef, useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import Layout from "@/components/layout/Layout";
import Image from "next/image";
import { inter } from "@/utils/fonts";
import { PricingAPI } from "@/utils/API";
// import UserManagementSection from "@/components/admin/UserManagementSection";
import styles from "@/styles/subscription.module.css";
import { toast } from "react-toastify";
import {
    ActionIcon,
    Badge,
    Button,
    Card,
    Group,
    Paper,
    SimpleGrid,
    Stack,
    Switch,
    Text,
    TextInput,
    Textarea,
    ThemeIcon,
    Title,
} from "@mantine/core";
import { Bell, Building2, UploadCloud, X } from "lucide-react";

const PREFERENCES_PRODUCT_SLUG =
    String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase() === 'concord'
        ? 'loan'
        : String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase();

const Preferences = () => {

    const [logoPreview, setLogoPreview] = useState(null);
    const [isDragging, setIsDragging] = useState(false);
    const [uploading, setUploading] = useState(false);
    const fileInputRef = useRef(null);
    const { user } = useAuth();
    const [prefilled, setPrefilled] = useState(false);
    const [preferences, setPreferences] = useState({
        companyName: "",
        company_logo: null,
        description: "",
        emailNotifications: true,
        pushNotifications: false,
        marketingEmails: false,
    });
    const isClientAdmin = user?.activeRole === 'client_admin' || user?.activeRole === 'dokrunch_admin';


    const getCompanyNameFromUser = () =>
        (
            user?.company_name ||
            user?.company?.name ||
            user?.organization?.name ||
            user?.loan_officer_profile?.company_name ||
            ""
        ).toString();

    const handleImage = (event) => {
        const file = event.target.files?.[0];
        if (file) {
            const reader = new FileReader()
            reader.onload = (e) => {
                setLogoPreview(e.target?.result);
                setPreferences((prev) => ({
                    ...prev,
                    company_logo: file,
                }))
            }
            reader.readAsDataURL(file)
        }
    }

    const triggerFileInput = () => {
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

    const handleDragOver = (e) => {
        e.preventDefault();
        setIsDragging(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        setIsDragging(false);
    };

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) {
            const reader = new FileReader()
            reader.onload = (e) => {
                setLogoPreview(e.target?.result)
            }
            reader.readAsDataURL(file)

            setPreferences((prev) => ({
                ...prev,
                company_logo: file,
            }))
        }
    };

    const removeLogo = () => {
        setLogoPreview(null);
        setPreferences((prev) => ({
            ...prev,
            company_logo: null,
        }));
    }

    const handleInputChange = (field, value) => {
        setPreferences((prev) => ({
            ...prev,
            [field]: value,
        }))
    }

    useEffect(() => {
        if (!user || prefilled) return;
        const companyName = getCompanyNameFromUser();
        setPreferences((prev) => ({
            ...prev,
            companyName: prev.companyName || companyName,
        }));
        if (!logoPreview && user.company_logo) {
            setLogoPreview(user.company_logo);
        }
        setPrefilled(true);
    }, [user, prefilled, logoPreview]);

    const handleCancel = () => {
        setPreferences((prev) => ({
            ...prev,
            companyName: getCompanyNameFromUser(),
            company_logo: null,
            description: "",
            emailNotifications: true,
            pushNotifications: false,
            marketingEmails: false,
        }));
        setLogoPreview(user?.company_logo || null);
    };

    const handleSave = async () => {
        const companyName = (preferences.companyName || '').trim();
        const hasLogo = Boolean(preferences.company_logo);

        if (!hasLogo && !companyName) {
            alert("Please provide a company name or upload a logo.");
            return;
        }

        if (hasLogo) {
            const isImage = preferences.company_logo?.type.startsWith('image/');
            if (!isImage) {
                toast.info("Please upload a valid image file for the logo.");
                return;
            }
        }

        setUploading(true);
        let fileUrl = null;
        if (hasLogo) {
            const reader = new FileReader();
            const fileData = await new Promise((resolve, reject) => {
                reader.onload = (e) => resolve(e.target.result);
                reader.onerror = (e) => reject(e);
                reader.readAsDataURL(preferences.company_logo);
            });
            const res = await fetch('/api/upload-to-cloudinary', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ data: fileData }),
            });
            const data = await res.json();
            fileUrl = data.url;
        }

        const response = await PricingAPI.post('/update-logo/', {
            url: fileUrl,
            company_name: companyName,
            product_slug: PREFERENCES_PRODUCT_SLUG,
        });
        setUploading(false);
        if (response.status === 200) {
            toast.success(hasLogo ? "Logo updated successfully!" : "Company details saved successfully!");
            window.location.reload(); // Refresh to show updated logo/company info
        } else {
            toast.error("Failed to update company details. Please try again.");
        }
    }

    return (
        <Layout title={'Preferences'}>
           {isClientAdmin && (
             <div className={["w-full p-4 md:p-6 space-y-4 md:space-y-6", inter.className].join(' ')}>
                <Paper
                    radius="lg"
                    p="lg"
                    // withBorder
                    // className="overflow-hidden"
                    className={styles.hero}
                >
                    <Group justify="space-between"
                     align="flex-start" wrap="wrap">
                        <div>
                            <Group gap={8} mb={6}>
                                <ThemeIcon radius="xl" variant="light" style={{ color: "var(--primary)" }}>
                                    <Building2 size={15} />
                                </ThemeIcon>
                                <Text size="xs" fw={700} tt="uppercase" c="dimmed">Account Preferences</Text>
                            </Group>
                            <Title order={2}>Preferences</Title>
                            <Text c="dimmed" mt={4}>
                                Manage company branding and notification settings in one place.
                            </Text>
                        </div>
                        <Badge
                            variant="light"
                            style={{
                                color: "var(--text-secondary)",
                                background: "color-mix(in srgb, var(--secondary) 12%, var(--bg-primary))",
                                border: "1px solid var(--text-secondary)",
                            }}
                        >
                            Profile Settings
                        </Badge>
                    </Group>
                </Paper>

                  <Group justify="flex-end" gap="sm">
                    <Button
                        variant="light"
                        onClick={handleCancel}
                        style={{
                            color: "var(--text-primary)",
                            background: "var(--secondary)",
                            border: "1px solid color-mix(in srgb, var(--secondary) 30%, var(--border-color))",
                        }}
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={() => handleSave()}
                        loading={uploading}
                        style={{
                            backgroundColor: "var(--primary)",
                            color: "#fff",
                        }}
                    >
                        Save Preferences
                    </Button>
                </Group>

                <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
                    <Card withBorder radius="lg" p="lg">
                        <Stack gap="md">
                            <div>
                                <Title order={4}>Company Information</Title>
                                <Text size="sm" c="dimmed">Update your company details and branding.</Text>
                            </div>

                            <input
                                type="file"
                                ref={fileInputRef}
                                style={{ display: "none" }}
                                onChange={handleImage}
                            />

                            <div
                                className="rounded-lg border-2 border-dashed p-5 text-center transition-all"
                                onDrop={handleDrop}
                                onDragOver={handleDragOver}
                                onDragLeave={handleDragLeave}
                                onClick={triggerFileInput}
                                style={{
                                    pointerEvents: uploading ? "none" : "auto",
                                    opacity: uploading ? 0.5 : 1,
                                    cursor: uploading ? "not-allowed" : "pointer",
                                    borderColor: isDragging
                                        ? "var(--primary)"
                                        : "color-mix(in srgb, var(--primary) 30%, var(--border-color))",
                                    background: isDragging
                                        ? "color-mix(in srgb, var(--primary) 10%, var(--bg-primary))"
                                        : "var(--bg-secondary)",
                                }}
                            >
                                {logoPreview ? (
                                    <div className="relative mx-auto w-fit">
                                        <Image
                                            src={logoPreview || "/placeholder.svg"}
                                            alt="Logo preview"
                                            width={170}
                                            height={120}
                                            className="rounded-lg object-contain"
                                        />
                                        <ActionIcon
                                            variant="filled"
                                            color="red"
                                            radius="xl"
                                            className="absolute -right-2 -top-2"
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                removeLogo();
                                            }}
                                        >
                                            <X size={14} />
                                        </ActionIcon>
                                    </div>
                                ) : (
                                    <Stack align="center" gap={6}>
                                        <ThemeIcon radius="xl" size={40} variant="light" style={{ color: "var(--primary)" }}>
                                            <UploadCloud size={20} />
                                        </ThemeIcon>
                                        <Text fw={600}>Drag and drop logo here, or click to browse</Text>
                                        <Text size="xs" c="dimmed">Accepted image formats only</Text>
                                    </Stack>
                                )}
                            </div>

                            <TextInput
                                label="Company Name"
                                placeholder="Enter your company name"
                                value={preferences.companyName}
                                onChange={(e) => handleInputChange("companyName", e.target.value)}
                            />
                            <Textarea
                                label="Description"
                                placeholder="Enter a brief description of your company"
                                minRows={4}
                                value={preferences.description}
                                onChange={(e) => handleInputChange("description", e.target.value)}
                            />
                        </Stack>
                    </Card>

                    <Card withBorder radius="lg" p="lg">
                        <Stack gap="md">
                            <Group gap={8}>
                                <ThemeIcon radius="xl" variant="default" bg="var(--primary)" style={{ color: "var(--secondary)" }}>
                                    <Bell size={18} />
                                </ThemeIcon>
                                <div>
                                    <Title order={4}>Notifications</Title>
                                    <Text size="sm" c="dimmed">Configure how you receive notifications.</Text>
                                </div>
                            </Group>

                            <Paper withBorder radius="md" p="sm" bg="var(--bg-secondary)">
                                <Group justify="space-between" align="center">
                                    <div>
                                        <Text fw={600}>Email Notifications</Text>
                                        <Text size="xs" c="dimmed">Receive notifications via email.</Text>
                                    </div>
                                    <Switch
                                        checked={preferences.emailNotifications}
                                        onChange={(event) => handleInputChange("emailNotifications", event.currentTarget.checked)}
                                        styles={{
                                            track: preferences.emailNotifications
                                                ? {
                                                    backgroundColor: "var(--primary)",
                                                    borderColor: "var(--primary)",
                                                }
                                                : undefined,
                                        }}
                                    />
                                </Group>
                            </Paper>

                            <Paper withBorder radius="md" p="sm" bg="var(--bg-secondary)">
                                <Group justify="space-between" align="center">
                                    <div>
                                        <Text fw={600}>Push Notifications</Text>
                                        <Text size="xs" c="dimmed">Receive push notifications in your browser.</Text>
                                    </div>
                                    <Switch
                                        checked={preferences.pushNotifications}
                                        onChange={(event) => handleInputChange("pushNotifications", event.currentTarget.checked)}
                                        styles={{
                                            track: preferences.pushNotifications
                                                ? {
                                                    backgroundColor: "var(--primary)",
                                                    borderColor: "var(--primary)",
                                                }
                                                : undefined,
                                        }}
                                    />
                                </Group>
                            </Paper>

                            <Paper withBorder radius="md" p="sm" bg="var(--bg-secondary)">
                                <Group justify="space-between" align="center">
                                    <div>
                                        <Text fw={600}>Marketing Emails</Text>
                                        <Text size="xs" c="dimmed">Get updates about product features and releases.</Text>
                                    </div>
                                    <Switch
                                        checked={preferences.marketingEmails}
                                        onChange={(event) => handleInputChange("marketingEmails", event.currentTarget.checked)}
                                        styles={{
                                            track: preferences.marketingEmails
                                                ? {
                                                    backgroundColor: "var(--secondary)",
                                                    borderColor: "var(--secondary)",
                                                }
                                                : undefined,
                                        }}
                                    />
                                </Group>
                            </Paper>
                        </Stack>
                    </Card>
                </SimpleGrid>

                {/* <UserManagementSection /> */}

              
            </div>
           )}
        </Layout>
    )
}

export default Preferences
