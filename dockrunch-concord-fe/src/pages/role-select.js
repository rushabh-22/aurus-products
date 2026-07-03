import { useAuth } from "@/context/AuthContext";
import withAuth from "@/components/shared/withAuth";
import { Card, Text, Title, Stack, Loader } from "@mantine/core";
import {
  ShieldCheckIcon,
  BriefcaseBusinessIcon,
  UserCircle2Icon,
} from "lucide-react";
import { useState } from "react";
import Image from "next/image";
import dockrunLogo from '@/assets/dockrun_light.jpeg';

const RoleSelect = () => {
  const { user, roleSelect } = useAuth();
  const [selectingRole, setSelectingRole] = useState(null);

  // Role config (icon + description)
  const roleMeta = {
    admin: {
      icon: ShieldCheckIcon,
      title: "Administrator",
      description: "Manage users, settings, and platform operations.",
      color: "bg-indigo-50 text-indigo-600",
    },
    loan_officer: {
      icon: BriefcaseBusinessIcon,
      title: "Loan Officer",
      description: "Handle applicants, review loans, and manage approvals.",
      color: "bg-emerald-50 text-emerald-600",
    },
  };

  const formatRole = (role) =>
    role
      .split("_")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");

  const handleRoleSelect = async (role) => {
    if (selectingRole) return;
    setSelectingRole(role);
    try {
      await roleSelect(role);
    } finally {
      setSelectingRole(null);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 px-6 py-10">
      <Card
        shadow="lg"
        radius="xl"
        padding="xl"
        gap="lg"
        className="w-full max-w-3xl border border-slate-200 border-l-[4px] border-l-[var(--secondary)] bg-white"
      >
        <Stack gap="lg">
          {/* Heading */}
          <div className="text-center">
            <Title order={2} className="text-slate-800">
              Select Your Role
            </Title>
            <Text size="sm" c="dimmed" className="mt-1">
              Choose how you want to continue
            </Text>
          </div>

          {/* Role Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mt-2">
            {user.role.map((role) => {
              const meta = roleMeta[role] || {};
              const Icon = meta.icon || UserCircle2Icon;

              return (
                <button
                  key={role}
                  onClick={() => handleRoleSelect(role)}
                  disabled={Boolean(selectingRole)}
                  className="
                    group w-full rounded-2xl border border-slate-200 bg-white
                    p-6 text-left shadow-sm transition-all duration-200
                    hover:border-border-color hover:shadow-md hover:-translate-y-1
                    disabled:cursor-not-allowed disabled:opacity-70
                  "
                >
                  {/* Icon */}
                  <div
                    className={`mb-4 flex h-16 w-16  items-center justify-center rounded-2xl transition ${meta.color || "bg-blue-50 text-blue-600"}`}
                  >
                    <Icon size={34} />
                  </div>

                  {/* Title */}
                  <h3 className="text-lg font-semibold text-slate-800">
                    {meta.title || formatRole(role)}
                  </h3>

                  {/* Description */}
                  <p className="mt-2 text-sm leading-relaxed text-slate-500">
                    {meta.description || "Continue using this role."}
                  </p>
                </button>
              );
            })}
           
          </div>
          {selectingRole && (
            <div className="mt-1 flex items-center justify-center gap-2 text-sm text-slate-600">
              <Loader size="sm" />
              <span>Loading your workspace preview...</span>
            </div>
          )}
        </Stack>

        <Stack>
           <div className="  h-[40px] flex flex-1 items-end  justify-end mt-5">
                    <div className=" flex flex-row justify-center items-center text-end gap-2 
                   
                     "  >
                    <div className=" text-sm text-text-primary font-semibold   mt-1">Powered by</div>
                    <Image
                        src={dockrunLogo}
                        alt="DoKrunch"
                        width={76}
                        height={76}
                        // className={styles.processingBrandLogo  border-b-2 border-l-2 border-bg-newS rounded-bl-lg pl-1}
                        className=" w-24 h-9 object-contain "
                        priority
                    />
                    </div>
                </div>
        </Stack>
      </Card>
    </div>
  );
};

export default withAuth(RoleSelect);
