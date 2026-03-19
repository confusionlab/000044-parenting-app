require "cocoapods"

module GrowKidsCocoaPodsNullPathGuard
  def allowable_project_paths(paths)
    rejected_paths = paths.select { |path| path.to_s.include?("\0") }
    if rejected_paths.any?
      Pod::UI.warn("Skipping #{rejected_paths.count} CocoaPods path entries containing null bytes.")
    end

    super(paths.reject { |path| path.to_s.include?("\0") })
  end

  def add_file_accessors_paths_to_pods_group(file_accessor_key, group_key = nil, reflect_file_system_structure = false)
    file_accessors.flat_map do |file_accessor|
      paths = file_accessor.send(file_accessor_key)
      paths = allowable_project_paths(paths)
      next [] if paths.empty?

      pod_name = file_accessor.spec.name
      preserve_pod_file_structure_flag = (sandbox.local?(pod_name) || preserve_pod_file_structure) && reflect_file_system_structure
      base_path = preserve_pod_file_structure_flag ? common_path(paths) : nil
      actual_group_key = preserve_pod_file_structure_flag ? nil : group_key
      group = pods_project.group_for_spec(pod_name, actual_group_key)

      begin
        paths.map do |path|
          pods_project.add_file_reference(path, group, preserve_pod_file_structure_flag, base_path)
        end
      rescue ArgumentError => error
        raise unless error.message.include?("null byte")

        Pod::UI.warn("Null-byte CocoaPods path while installing '#{file_accessor_key}' for pod '#{pod_name}'.")
        Pod::UI.warn("Base path: #{base_path.inspect}")
        paths.each do |path|
          Pod::UI.warn("Path: #{path.inspect}")
        end
        raise
      end
    end
  end
end

Pod::Installer::Xcode::PodsProjectGenerator::FileReferencesInstaller.prepend(
  GrowKidsCocoaPodsNullPathGuard
)
