require "cocoapods"
require "pathname"

module GrowKidsCocoaPodsNullPathGuard
  def sanitize_path(value)
    return value if value.nil?

    path_string = value.is_a?(Pathname) ? value.to_s : value.to_s
    cleaned_string = path_string.delete("\0")
    Pathname(cleaned_string)
  end

  def allowable_project_paths(paths)
    sanitized_paths = paths.map { |path| sanitize_path(path) }
    rejected_paths = sanitized_paths.select { |path| path.to_s.include?("\0") }
    if rejected_paths.any?
      Pod::UI.warn("Skipping #{rejected_paths.count} CocoaPods path entries containing null bytes.")
    end

    super(sanitized_paths.reject { |path| path.to_s.include?("\0") })
  end

  def group_for_path_in_group(absolute_pathname, group, reflect_file_system_structure, base_path = nil)
    super(
      sanitize_path(absolute_pathname),
      group,
      reflect_file_system_structure,
      sanitize_path(base_path)
    )
  rescue ArgumentError => error
    raise unless error.message.include?("null byte")

    if reflect_file_system_structure
      Pod::UI.warn("Retrying CocoaPods file reference without reflected file-system groups for #{absolute_pathname.inspect}.")
      return super(sanitize_path(absolute_pathname), group, false, nil)
    end

    raise
  end

  def add_file_reference(absolute_path, group, reflect_file_system_structure = false, base_path = nil)
    super(
      sanitize_path(absolute_path),
      group,
      reflect_file_system_structure,
      sanitize_path(base_path)
    )
  rescue ArgumentError => error
    raise unless error.message.include?("null byte")

    if reflect_file_system_structure
      Pod::UI.warn("Retrying CocoaPods add_file_reference without reflected file-system groups for #{absolute_path.inspect}.")
      return super(sanitize_path(absolute_path), group, false, nil)
    end

    raise
  end

  def add_file_accessors_paths_to_pods_group(file_accessor_key, group_key = nil, reflect_file_system_structure = false)
    file_accessors.flat_map do |file_accessor|
      paths = file_accessor.send(file_accessor_key)
      paths = allowable_project_paths(paths)
      next [] if paths.empty?

      pod_name = file_accessor.spec.name
      preserve_pod_file_structure_flag = (sandbox.local?(pod_name) || preserve_pod_file_structure) && reflect_file_system_structure
      base_path = preserve_pod_file_structure_flag ? sanitize_path(common_path(paths)) : nil
      actual_group_key = preserve_pod_file_structure_flag ? nil : group_key
      group = pods_project.group_for_spec(pod_name, actual_group_key)

      begin
        paths.map do |path|
          pods_project.add_file_reference(
            sanitize_path(path),
            group,
            preserve_pod_file_structure_flag,
            base_path
          )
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
